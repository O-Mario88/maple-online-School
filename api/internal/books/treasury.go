package books

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"strings"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/ledger"
)

// Maple's treasury (docs/maple-wallet-ledger-spec.md, section 4; phase 23i): Maple's admins record each provider
// settlement that moves money out of Mobile Money or card clearing into a bank, and each transfer of the daily
// Study Credits sweep once it is made, and see the day's controls and whether automated payouts are frozen.

const treasuryPath = "/api/v1/command/treasury/"

// settlementClearing is the clearing account each payment rail settles out of.
var settlementClearing = map[string]string{
	"mtn_momo": ledger.MobileMoneyClearing, "airtel_money": ledger.MobileMoneyClearing, "mpesa": ledger.MobileMoneyClearing, "card": ledger.CardClearing,
}

func (h *Handler) mountTreasury(r chi.Router) {
	r.Get(treasuryPath, h.treasury)
	r.Post(treasuryPath+"settlements/", h.recordSettlement)
	r.Post(treasuryPath+"sweeps/", h.recordSweep)
}

type controlRow struct {
	Name     string `json:"name"`
	Passed   bool   `json:"passed"`
	Variance int64  `json:"variance"`
	Detail   string `json:"detail"`
}

// treasury is the day's controls checked now, and the freeze the last recorded run set.
func (h *Handler) treasury(w http.ResponseWriter, r *http.Request) {
	var c ledger.Controls
	var frozen bool
	err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		var err error
		if c, err = ledger.CheckControls(r.Context(), tx, h.now(), ""); err != nil {
			return err
		}
		frozen, err = ledger.PayoutsFrozen(r.Context(), tx)
		return err
	})
	if err != nil {
		fail(w, "treasury", err)
		return
	}
	rows := make([]controlRow, 0, len(c.Results))
	for _, x := range c.Results {
		rows = append(rows, controlRow{Name: x.Name, Passed: x.Passed, Variance: x.Variance, Detail: x.Detail})
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{
		"controls": rows, "sweep_ugx": c.Sweep, "margin": c.Margin, "freeze_now": c.FreezePayouts, "payouts_frozen": frozen,
	})
}

// recordSettlement posts a provider's settlement out of clearing, into the segregated wallet bank for Study
// Credits top-ups or the operating bank otherwise, once per reference and never more than is waiting.
func (h *Handler) recordSettlement(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Reference string `json:"reference"`
		Method    string `json:"method"`
		Account   string `json:"account"`
		AmountUGX int64  `json:"amount_ugx"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Fill in the settlement's details.")
		return
	}
	ref := strings.TrimSpace(in.Reference)
	clearing, known := settlementClearing[in.Method]
	problem := ""
	switch {
	case !paymentReference.MatchString(ref):
		problem = "A reference is 3 to 40 letters, digits or dashes."
	case !known:
		problem = "Choose the rail that settled: MTN Mobile Money, Airtel Money or card."
	case in.Account != "wallet" && in.Account != "operating":
		problem = "Choose the bank it reached: the segregated wallet account or the operating account."
	case in.AmountUGX <= 0:
		problem = "Enter an amount above zero."
	}
	if problem != "" {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", problem)
		return
	}
	stream := ledger.Settlement
	if in.Account == "wallet" {
		stream = ledger.WalletTreasury
	}
	entry := ledger.ClearingSettled("settlement:"+ref, h.today(), clearing, in.AmountUGX, stream)
	err := h.postTreasury(r, entry, func(ctx context.Context, tx pgx.Tx) error {
		waiting, err := ledger.InClearing(ctx, tx, clearing, in.Account == "wallet")
		if err != nil {
			return err
		}
		if in.AmountUGX > waiting {
			return refused{http.StatusBadRequest, "invalid", fmt.Sprintf("Only UGX %d is waiting to settle on that rail.", waiting)}
		}
		return nil
	})
	if err != nil {
		fail(w, "record settlement", err)
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, map[string]any{"reference": ref, "amount_ugx": in.AmountUGX, "account": in.Account})
}

// recordSweep posts the transfer treasury made for the daily sweep: positive from the operating bank into the
// segregated wallet bank, negative released back out of it.
func (h *Handler) recordSweep(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Reference string `json:"reference"`
		AmountUGX int64  `json:"amount_ugx"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Fill in the transfer's details.")
		return
	}
	ref := strings.TrimSpace(in.Reference)
	switch {
	case !paymentReference.MatchString(ref):
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "A reference is 3 to 40 letters, digits or dashes.")
		return
	case in.AmountUGX == 0:
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Enter the amount moved: positive into the wallet account, negative out of it.")
		return
	}
	entry := ledger.TreasurySweep("sweep:"+ref, h.today(), in.AmountUGX)
	err := h.postTreasury(r, entry, func(ctx context.Context, tx pgx.Tx) error {
		if in.AmountUGX > 0 {
			return nil
		}
		held, err := ledger.Balance(ctx, tx, ledger.SegregatedWallet)
		if err != nil {
			return err
		}
		if -in.AmountUGX > held {
			return refused{http.StatusBadRequest, "invalid", fmt.Sprintf("The wallet account holds only UGX %d.", held)}
		}
		return nil
	})
	if err != nil {
		fail(w, "record sweep", err)
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, map[string]any{"reference": ref, "amount_ugx": in.AmountUGX})
}

// postTreasury posts a treasury entry once, after check passes, serialised with every other treasury entry so two
// at once can't both take the same money.
func (h *Handler) postTreasury(r *http.Request, e ledger.Entry, check func(context.Context, pgx.Tx) error) error {
	admin := identity.UserFrom(r.Context()).ID
	e.PostedBy = &admin
	return pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		if _, err := tx.Exec(r.Context(), `SELECT pg_advisory_xact_lock(hashtextextended('maple-treasury', 0))`); err != nil {
			return fmt.Errorf("lock the treasury: %w", err)
		}
		var recorded bool
		if err := tx.QueryRow(r.Context(), `SELECT EXISTS (SELECT 1 FROM journal_entries WHERE idempotency_key = $1)`, e.Key).Scan(&recorded); err != nil {
			return fmt.Errorf("look up the reference: %w", err)
		}
		if recorded {
			return refused{http.StatusConflict, "duplicate", "That reference is already recorded."}
		}
		if err := check(r.Context(), tx); err != nil {
			return err
		}
		posted, err := ledger.Post(r.Context(), tx, e)
		if errors.Is(err, ledger.ErrPeriodLocked) {
			return refused{http.StatusConflict, "period_locked", "This month's books are closed."}
		}
		if err != nil {
			return err
		}
		if !posted.Created {
			return refused{http.StatusConflict, "duplicate", "That reference is already recorded."}
		}
		return nil
	})
}
