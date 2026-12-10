package studycredits

// Refunds of unspent Study Credits (docs/maple-wallet-ledger-spec.md, flow 7, Option A until legal approves B). The
// credits go back only to the rail that paid for them, drawing on the newest top-ups first, never beyond what a
// top-up brought in, and only once it has been held for refundHold (the anti-money-laundering cooling period). The
// provider's refund, the refund's record and the ledger entry are one transaction: if the provider refuses, nothing
// changes.

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/finance"
	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/ledger"
)

const (
	refundHold   = 7 * 24 * time.Hour
	refundPrefix = "studycredits:refund:"
)

// errProviderRefund is a provider that wouldn't send a part back. Parts already sent are kept, so the money that
// left is always recorded.
var errProviderRefund = errors.New("the provider didn't refund")

// refusal is a refund the parent can't have, and why.
type refusal struct{ code, detail string }

func (e refusal) Error() string { return e.detail }

// refundable is what one top-up can still give back, through the provider that took it.
type refundable struct {
	id        int64
	method    string
	reference string
	left      int64
}

func (h *Handler) refund(w http.ResponseWriter, r *http.Request) {
	var in struct {
		AmountUGX int64 `json:"amount_ugx"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil || in.AmountUGX <= 0 {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Enter an amount above zero to refund.")
		return
	}
	holder := identity.UserFrom(r.Context()).ID
	parts, err := h.refundCredits(r.Context(), holder, in.AmountUGX)
	var no refusal
	if errors.As(err, &no) {
		httpx.WriteError(w, http.StatusBadRequest, no.code, no.detail)
		return
	}
	if errors.Is(err, errProviderRefund) {
		httpx.WriteError(w, http.StatusBadGateway, "refund_failed", "The provider couldn't send the refund. Please try again later.")
		return
	}
	if err != nil {
		fail(w, err)
		return
	}
	refunded := int64(0)
	for _, p := range parts {
		refunded += p.AmountUGX
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"refunded_ugx": refunded, "parts": parts})
}

type refundPart struct {
	TopUp     int64  `json:"topup_id"`
	AmountUGX int64  `json:"amount_ugx"`
	Method    string `json:"method"`
}

func (h *Handler) refundCredits(ctx context.Context, holder, amount int64) ([]refundPart, error) {
	var parts []refundPart
	err := pgx.BeginFunc(ctx, h.pool, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtextextended('studycredits', $1))`, holder); err != nil {
			return fmt.Errorf("lock the wallet: %w", err)
		}
		now := h.now()
		s, err := readStanding(ctx, tx, holder, now)
		if err != nil {
			return err
		}
		if amount > s.Balance {
			return refusal{"invalid", fmt.Sprintf("Your Study Credits hold UGX %d.", s.Balance)}
		}
		sources, err := maturedTopUps(ctx, tx, holder, now)
		if err != nil {
			return err
		}
		plan, err := planRefund(sources, amount)
		if err != nil {
			return err
		}
		for _, p := range plan {
			err := h.refundPart(ctx, tx, holder, now, p)
			if errors.Is(err, errProviderRefund) && len(parts) > 0 {
				slog.Warn("studycredits: partial refund", "holder", holder, "err", err)
				return nil
			}
			if err != nil {
				return err
			}
			parts = append(parts, refundPart{TopUp: p.id, AmountUGX: p.left, Method: p.method})
		}
		return nil
	})
	return parts, err
}

// maturedTopUps are the holder's confirmed top-ups past the hold with something left to give back, newest first.
func maturedTopUps(ctx context.Context, tx pgx.Tx, holder int64, now time.Time) ([]refundable, error) {
	rows, err := tx.Query(ctx, `SELECT t.id, t.method, t.provider_reference,
			t.amount_ugx - COALESCE((SELECT sum(r.amount_ugx) FROM study_credit_refunds r WHERE r.topup_id = t.id), 0)::bigint
		FROM study_credit_topups t
		WHERE t.holder_id = $1 AND t.status = 'succeeded' AND t.settled_at <= $2
		ORDER BY t.settled_at DESC, t.id DESC`, holder, now.Add(-refundHold))
	if err != nil {
		return nil, fmt.Errorf("refundable top-ups: %w", err)
	}
	out, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (refundable, error) {
		var x refundable
		err := row.Scan(&x.id, &x.method, &x.reference, &x.left)
		return x, err
	})
	if err != nil {
		return nil, fmt.Errorf("refundable top-ups: %w", err)
	}
	return out, nil
}

// planRefund draws amount from the top-ups in order; each part's left is what it gives back.
func planRefund(sources []refundable, amount int64) ([]refundable, error) {
	var plan []refundable
	rest := amount
	for _, s := range sources {
		if rest == 0 {
			break
		}
		if s.left <= 0 {
			continue
		}
		take := min(s.left, rest)
		plan = append(plan, refundable{id: s.id, method: s.method, reference: s.reference, left: take})
		rest -= take
	}
	if rest > 0 {
		return nil, refusal{"held", fmt.Sprintf("Only UGX %d can be refunded now: Study Credits are held for 7 days after they are bought.", amount-rest)}
	}
	return plan, nil
}

// refundPart sends one part back through the provider that took it, then records and posts it.
func (h *Handler) refundPart(ctx context.Context, tx pgx.Tx, holder int64, now time.Time, p refundable) error {
	refunder, ok := h.providers[p.method].(finance.Refunder)
	if !ok {
		return refusal{"no_provider", "Refunds to this payment method aren't connected yet."}
	}
	ref, err := refunder.Refund(ctx, p.reference, p.left, currency)
	if err != nil {
		return fmt.Errorf("%w: top-up %d: %w", errProviderRefund, p.id, err)
	}
	var id int64
	if err := tx.QueryRow(ctx, `INSERT INTO study_credit_refunds (holder_id, topup_id, amount_ugx, provider_reference)
		VALUES ($1, $2, $3, $4) RETURNING id`, holder, p.id, p.left, ref).Scan(&id); err != nil {
		return fmt.Errorf("record the refund: %w", err)
	}
	if _, err := ledger.RefundWallet(ctx, tx, ledger.Refund{Key: fmt.Sprint(refundPrefix, id), Holder: holder, Date: now, Amount: p.left}); err != nil {
		return fmt.Errorf("post the refund: %w", err)
	}
	return nil
}
