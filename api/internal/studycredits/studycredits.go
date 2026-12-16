// Package studycredits lets a parent or a learner buy Study Credits, Maple's closed-loop prepaid balance
// (docs/maple-wallet-ledger-spec.md; phase 23h), by mobile money or card, and see their balance. A purchase waits
// until the provider's signed confirmation reaches finance's webhook, which hands it to Confirm; only then are the
// credits added, through internal/ledger.TopUpWallet, which also posts the ledger entry. Purchases still waiting
// count towards the wallet caps, so a confirmation never takes a wallet past them. Credits are spent only on
// Maple's own Monthly and Termly plans and bootcamps; nothing here pays a teacher.
package studycredits

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"regexp"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/finance"
	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/ledger"
)

const (
	walletPath  = "/api/v1/study-credits/"
	parentRole  = "parent"
	learnerRole = "student"
	currency    = "UGX"
	// balanceCap and velocityCap mirror the database's chk_wallet_balance_bounds and chk_wallet_topup_velocity.
	balanceCap  = 500_000
	velocityCap = 1_000_000
	maxReason   = 200
	listed      = 20
	keyPrefix   = "studycredits:topup:"
	methodCard  = "card"
)

var (
	phonePattern = regexp.MustCompile(`^\+?[0-9]{9,15}$`)
	methods      = map[string]bool{"mtn_momo": true, "airtel_money": true, methodCard: true}
)

var _ finance.Confirmer = (*Handler)(nil)

type Handler struct {
	pool        *pgxpool.Pool
	requireUser func(http.Handler) http.Handler
	providers   map[string]finance.Provider
	now         func() time.Time
}

// NewHandler takes who collects each payment method (finance's providers); a method without one is refused.
func NewHandler(pool *pgxpool.Pool, requireUser func(http.Handler) http.Handler, providers map[string]finance.Provider) *Handler {
	return &Handler{pool: pool, requireUser: requireUser, providers: providers, now: time.Now}
}

func (h *Handler) Mount(r chi.Router) {
	r.Group(func(r chi.Router) {
		r.Use(h.requireUser, holdersOnly)
		r.Get(walletPath, h.wallet)
		r.Post(walletPath+"topups/", h.topUp)
		r.Post(walletPath+"refunds/", h.refund)
		r.Get(purchasesPath, h.purchases)
		r.Get(methodsPath, h.listMethods)
		r.Post(methodsPath, h.addMethod)
		r.Post(methodsPath+"{id}/primary/", h.primaryMethod)
		r.Delete(methodsPath+"{id}/", h.removeMethod)
	})
}

// holdersOnly lets parents and learners hold Study Credits (Edwin, 10 Dec 2026: "parents/learners" pay for
// bootcamps with them).
func holdersOnly(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		if role := identity.UserFrom(r.Context()).Role; role != parentRole && role != learnerRole {
			httpx.WriteError(w, http.StatusForbidden, "forbidden", "Study Credits are bought by parents and learners.")
			return
		}
		next.ServeHTTP(w, r)
	})
}

type topUpRow struct {
	ID            int64     `json:"id"`
	AmountUGX     int64     `json:"amount_ugx"`
	Method        string    `json:"method"`
	Status        string    `json:"status"`
	FailureReason string    `json:"failure_reason"`
	CreatedAt     time.Time `json:"created_at"`
}

// standing is a wallet's balance, what is still waiting to arrive and what was topped up in the last 30 days.
type standing struct {
	Balance, Pending, Recent int64
}

type querier interface {
	QueryRow(context.Context, string, ...any) pgx.Row
}

func readStanding(ctx context.Context, q querier, holder int64, now time.Time) (standing, error) {
	var s standing
	err := q.QueryRow(ctx, `SELECT
		COALESCE((SELECT balance_ugx FROM wallet_accounts WHERE holder_id = $1), 0)::bigint,
		COALESCE((SELECT sum(amount_ugx) FROM study_credit_topups WHERE holder_id = $1 AND status = 'pending'), 0)::bigint,
		COALESCE((SELECT sum(gross_ugx) FROM wallet_topups WHERE holder_id = $1 AND topped_up_at > $2), 0)::bigint`,
		holder, now.Add(-30*24*time.Hour)).Scan(&s.Balance, &s.Pending, &s.Recent)
	if err != nil {
		return s, fmt.Errorf("read the wallet: %w", err)
	}
	return s, nil
}

func (h *Handler) wallet(w http.ResponseWriter, r *http.Request) {
	holder := identity.UserFrom(r.Context()).ID
	s, err := readStanding(r.Context(), h.pool, holder, h.now())
	if err != nil {
		fail(w, err)
		return
	}
	rows, err := h.pool.Query(r.Context(), `SELECT id, amount_ugx, method, status, failure_reason, created_at
		FROM study_credit_topups WHERE holder_id = $1 ORDER BY created_at DESC, id DESC LIMIT $2`, holder, listed)
	if err != nil {
		fail(w, fmt.Errorf("list top-ups: %w", err))
		return
	}
	tops, err := pgx.CollectRows(rows, pgx.RowToStructByPos[topUpRow])
	if err != nil {
		fail(w, fmt.Errorf("list top-ups: %w", err))
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{
		"balance_ugx": s.Balance, "pending_ugx": s.Pending, "topped_up_30_days_ugx": s.Recent,
		"balance_cap_ugx": balanceCap, "topup_cap_30_days_ugx": velocityCap, "topups": tops,
	})
}

type topUpIn struct {
	AmountUGX int64  `json:"amount_ugx"`
	Method    string `json:"method"`
	Phone     string `json:"phone"`
}

func (in topUpIn) clean() (topUpIn, string) {
	out := topUpIn{AmountUGX: in.AmountUGX, Method: strings.ToLower(strings.TrimSpace(in.Method)),
		Phone: strings.ReplaceAll(strings.TrimSpace(in.Phone), " ", "")}
	switch {
	case out.AmountUGX <= 0:
		return out, "Enter an amount above zero."
	case out.AmountUGX > balanceCap:
		return out, "Study Credits hold at most UGX 500,000."
	case !methods[out.Method]:
		return out, "Choose MTN Mobile Money, Airtel Money or a card."
	case out.Method == methodCard:
		out.Phone = ""
	case !phonePattern.MatchString(out.Phone):
		return out, "Enter the mobile money number that pays, for example +256772000111."
	}
	return out, ""
}

// topUp records a purchase inside the caps, then asks the provider to collect it.
func (h *Handler) topUp(w http.ResponseWriter, r *http.Request) {
	var raw topUpIn
	if err := httpx.DecodeJSON(r, &raw); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Fill in the top-up's details.")
		return
	}
	in, problem := raw.clean()
	if problem != "" {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", problem)
		return
	}
	provider, ok := h.providers[in.Method]
	if !ok {
		httpx.WriteError(w, http.StatusServiceUnavailable, "no_provider", "This payment method isn't connected yet.")
		return
	}
	holder := identity.UserFrom(r.Context()).ID
	id, problem, err := h.record(r.Context(), holder, in)
	switch {
	case err != nil:
		fail(w, err)
		return
	case problem != "":
		httpx.WriteError(w, http.StatusBadRequest, "over_cap", problem)
		return
	}
	ref, err := provider.Charge(r.Context(), finance.Charge{PaymentID: id, AmountMinor: in.AmountUGX, Currency: currency, Phone: in.Phone, Method: in.Method})
	if err != nil {
		slog.Warn("studycredits: charge", "topup", id, "err", err)
		if ferr := h.markFailed(r.Context(), id, "The provider couldn't start the payment."); ferr != nil {
			slog.Error("studycredits: fail top-up", "topup", id, "err", ferr)
		}
		httpx.WriteError(w, http.StatusBadGateway, "charge_failed", "The provider couldn't start the payment. Please try again.")
		return
	}
	if _, err := h.pool.Exec(r.Context(), `UPDATE study_credit_topups SET provider = $2, provider_reference = $3 WHERE id = $1`,
		id, provider.Name(), ref); err != nil {
		fail(w, fmt.Errorf("keep the provider's reference: %w", err))
		return
	}
	httpx.WriteJSON(w, http.StatusAccepted, map[string]any{"id": id, "status": "pending", "amount_ugx": in.AmountUGX, "method": in.Method})
}

// record adds a waiting purchase if, with everything already waiting, it keeps the wallet inside both caps. One
// holder's purchases are recorded one at a time.
func (h *Handler) record(ctx context.Context, holder int64, in topUpIn) (int64, string, error) {
	var id int64
	problem := ""
	err := pgx.BeginFunc(ctx, h.pool, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtextextended('studycredits', $1))`, holder); err != nil {
			return fmt.Errorf("lock the wallet: %w", err)
		}
		s, err := readStanding(ctx, tx, holder, h.now())
		if err != nil {
			return err
		}
		switch {
		case s.Balance+s.Pending+in.AmountUGX > balanceCap:
			problem = fmt.Sprintf("Study Credits hold at most UGX 500,000; you can add up to UGX %d now.", max(0, balanceCap-s.Balance-s.Pending))
			return nil
		case s.Recent+s.Pending+in.AmountUGX > velocityCap:
			problem = fmt.Sprintf("Up to UGX 1,000,000 of Study Credits can be bought in 30 days; you can add up to UGX %d now.",
				max(0, velocityCap-s.Recent-s.Pending))
			return nil
		}
		return tx.QueryRow(ctx, `INSERT INTO study_credit_topups (holder_id, method, phone, amount_ugx) VALUES ($1, $2, $3, $4) RETURNING id`,
			holder, in.Method, in.Phone, in.AmountUGX).Scan(&id)
	})
	if err != nil {
		return 0, "", fmt.Errorf("record the top-up: %w", err)
	}
	return id, problem, nil
}

// Confirm settles a provider's signed confirmation of a Study Credits purchase. It answers finance.ErrNotFound for
// a reference that isn't one, finance.ErrMismatch for a different amount or currency, and changes nothing for a
// purchase already settled.
func (h *Handler) Confirm(ctx context.Context, provider, ref string, ok bool, amount int64, cur, reason string) error {
	return pgx.BeginFunc(ctx, h.pool, func(tx pgx.Tx) error {
		var id, holder, want int64
		var method, status string
		err := tx.QueryRow(ctx, `SELECT id, holder_id, amount_ugx, method, status FROM study_credit_topups
			WHERE provider = $1 AND provider_reference = $2 FOR UPDATE`, provider, ref).Scan(&id, &holder, &want, &method, &status)
		if errors.Is(err, pgx.ErrNoRows) {
			return finance.ErrNotFound
		}
		if err != nil {
			return fmt.Errorf("top-up: %w", err)
		}
		if status != "pending" {
			return nil
		}
		if !ok {
			return declined(ctx, tx, id, reason)
		}
		if amount != want || !strings.EqualFold(cur, currency) {
			return finance.ErrMismatch
		}
		now := h.now()
		if _, err := ledger.TopUpWallet(ctx, tx, ledger.TopUp{Key: fmt.Sprint(keyPrefix, id), Holder: holder, Date: now, Gross: amount, Method: method}); err != nil {
			return fmt.Errorf("credit the wallet: %w", err)
		}
		_, err = tx.Exec(ctx, `UPDATE study_credit_topups SET status = 'succeeded', settled_at = $2 WHERE id = $1`, id, now)
		if err != nil {
			return fmt.Errorf("settle the top-up: %w", err)
		}
		return nil
	})
}

func (h *Handler) markFailed(ctx context.Context, id int64, reason string) error {
	_, err := h.pool.Exec(ctx, `UPDATE study_credit_topups SET status = 'failed', failure_reason = $2, settled_at = now()
		WHERE id = $1 AND status = 'pending'`, id, reason)
	return err
}

func declined(ctx context.Context, tx pgx.Tx, id int64, reason string) error {
	if reason = strings.TrimSpace(reason); reason == "" {
		reason = "The payment was declined."
	}
	if len(reason) > maxReason {
		reason = reason[:maxReason]
	}
	if _, err := tx.Exec(ctx, `UPDATE study_credit_topups SET status = 'failed', failure_reason = $2, settled_at = now() WHERE id = $1`, id, reason); err != nil {
		return fmt.Errorf("decline the top-up: %w", err)
	}
	return nil
}

func fail(w http.ResponseWriter, err error) {
	slog.Error("studycredits", "err", err)
	httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Something went wrong. Please try again.")
}
