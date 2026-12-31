package books

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/finance"
	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// A refund of one of Maple's payments takes two of its admins (Edwin, 12 Dec 2026; phase 27f, maker-checker). One
// requests it and the payment shows "Awaiting 2nd"; another approves it, and only then does the provider that took
// the payment send the money back, or turns it down. The database refuses a requester deciding their own refund.

const refundAwaiting = "Awaiting 2nd"

// PendingRefund is a refund waiting for a second admin.
type PendingRefund struct {
	ID          int64     `json:"id"`
	AmountUGX   int64     `json:"amount_ugx"`
	Reason      string    `json:"reason"`
	RequestedBy string    `json:"requested_by"`
	RequestedAt time.Time `json:"requested_at"`
}

const pendingRefundsSQL = `SELECT q.payment_id, q.id, q.amount_ugx, q.reason, COALESCE(NULLIF(u.full_name, ''), u.email), q.requested_at
	FROM maple_refund_requests q JOIN accounts_user u ON u.id = q.requested_by
	WHERE q.status = 'Awaiting 2nd' AND q.payment_id = ANY($1)`

// pendingRefundsOf maps each of the payments that has a refund waiting to it.
func pendingRefundsOf(ctx context.Context, db dbgen.DBTX, ids []int64) (map[int64]*PendingRefund, error) {
	rows, err := db.Query(ctx, pendingRefundsSQL, ids)
	if err != nil {
		return nil, fmt.Errorf("pending refunds: %w", err)
	}
	defer rows.Close()
	out := map[int64]*PendingRefund{}
	for rows.Next() {
		var payment int64
		p := &PendingRefund{}
		if err := rows.Scan(&payment, &p.ID, &p.AmountUGX, &p.Reason, &p.RequestedBy, &p.RequestedAt); err != nil {
			return nil, fmt.Errorf("pending refunds: %w", err)
		}
		out[payment] = p
	}
	return out, rows.Err()
}

// withPendingRefunds puts each of Maple's own payments' waiting refund on it.
func withPendingRefunds(ctx context.Context, db dbgen.DBTX, txns []Transaction) error {
	var ids []int64
	for _, t := range txns {
		if t.Source == "maple" {
			ids = append(ids, t.ID)
		}
	}
	if len(ids) == 0 {
		return nil
	}
	pending, err := pendingRefundsOf(ctx, db, ids)
	if err != nil {
		return err
	}
	for i := range txns {
		if txns[i].Source == "maple" {
			txns[i].PendingRefund = pending[txns[i].ID]
		}
	}
	return nil
}

// paymentNow is one of Maple's payments as it now stands, with any refund waiting.
func paymentNow(ctx context.Context, tx pgx.Tx, id int64) (Transaction, error) {
	m, err := dbgen.New(tx).LockMaplePayment(ctx, id)
	if err != nil {
		return Transaction{}, err
	}
	out := []Transaction{mapleTransaction(m)}
	if err := withPendingRefunds(ctx, tx, out); err != nil {
		return Transaction{}, err
	}
	return out[0], nil
}

// refundable refuses a refund of amount the payment can't give, or one no provider can send back.
func (h *Handler) refundable(m dbgen.MaplePayment, amount int64, reason string) (finance.Refunder, error) {
	left := m.AmountUgx - m.RefundedUgx
	switch {
	case m.Status != txnSuccessful:
		return nil, refused{http.StatusConflict, "not_refundable", "Only successful payments can be refunded."}
	case m.Gateway == "" || !m.GatewayRef.Valid:
		return nil, refused{http.StatusConflict, "outside_gateways", fmt.Sprintf("%s came in outside the payment providers, so no provider can refund it. "+
			"Pay it back the way it came.", m.Reference)}
	case reason == "" || len(reason) > maxRefundReason:
		return nil, refused{http.StatusBadRequest, "invalid", "Give a reason for the refund."}
	case amount <= 0:
		return nil, refused{http.StatusBadRequest, "invalid", "Enter a refund amount above zero."}
	case amount > left:
		return nil, refused{http.StatusBadRequest, "invalid", fmt.Sprintf("That is more than the %s left to refund.", grouped(left))}
	}
	refunder, ok := h.providers[m.Method].(finance.Refunder)
	if !ok {
		return nil, refused{http.StatusServiceUnavailable, "no_provider", "No payment provider that can refund is set up for this payment method."}
	}
	return refunder, nil
}

// refundPayment asks for a refund; it waits for a second admin to approve it.
func (h *Handler) refundPayment(w http.ResponseWriter, r *http.Request) {
	var in struct {
		AmountUGX int64  `json:"amount_ugx"`
		Reason    string `json:"reason"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Enter the refund's amount and reason.")
		return
	}
	reason := strings.TrimSpace(in.Reason)
	h.onPayment(w, r, "request refund", http.StatusAccepted, func(tx pgx.Tx, _ *dbgen.Queries, m dbgen.MaplePayment) error {
		if _, err := h.refundable(m, in.AmountUGX, reason); err != nil {
			return err
		}
		pending, err := pendingRefundsOf(r.Context(), tx, []int64{m.ID})
		if err != nil {
			return err
		}
		if pending[m.ID] != nil {
			return refused{http.StatusConflict, "awaiting_2nd", fmt.Sprintf("A refund of %s is already waiting for a second admin.", grouped(pending[m.ID].AmountUGX))}
		}
		_, err = tx.Exec(r.Context(), `INSERT INTO maple_refund_requests (payment_id, amount_ugx, reason, requested_by) VALUES ($1, $2, $3, $4)`,
			m.ID, in.AmountUGX, reason, identity.UserFrom(r.Context()).ID)
		return err
	})
}

func (h *Handler) approveRefund(w http.ResponseWriter, r *http.Request) { h.decideRefund(w, r, true) }
func (h *Handler) rejectRefund(w http.ResponseWriter, r *http.Request)  { h.decideRefund(w, r, false) }

// decideRefund has a second admin approve a waiting refund, which the provider then sends back, or turn it down.
func (h *Handler) decideRefund(w http.ResponseWriter, r *http.Request, approve bool) {
	rid, err := strconv.ParseInt(chi.URLParam(r, "rid"), 10, 64)
	if err != nil || rid <= 0 {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "There is no such refund.")
		return
	}
	me := identity.UserFrom(r.Context()).ID
	var out Transaction
	err = pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		var payment, amount, requester int64
		var reason, status string
		err := tx.QueryRow(r.Context(), `SELECT payment_id, amount_ugx, reason, requested_by, status FROM maple_refund_requests WHERE id = $1 FOR UPDATE`, rid).
			Scan(&payment, &amount, &reason, &requester, &status)
		switch {
		case errors.Is(err, pgx.ErrNoRows):
			return refused{http.StatusNotFound, "not_found", "There is no such refund."}
		case err != nil:
			return err
		case status != refundAwaiting:
			return refused{http.StatusConflict, "decided", "That refund is already " + strings.ToLower(status) + "."}
		case requester == me:
			return refused{http.StatusForbidden, "own_request", "A second admin approves a refund; you asked for this one."}
		}
		decision := "Rejected"
		if approve {
			decision = "Approved"
			if err := h.sendRefund(r.Context(), dbgen.New(tx), payment, amount, reason, me); err != nil {
				return err
			}
		}
		if _, err := tx.Exec(r.Context(), `UPDATE maple_refund_requests SET status = $2, decided_by = $3, decided_at = now() WHERE id = $1`, rid, decision, me); err != nil {
			return err
		}
		out, err = paymentNow(r.Context(), tx, payment)
		return err
	})
	if err != nil {
		fail(w, "decide refund", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"transaction": out})
}

// refundMinor is what gives back amount shillings of a payment, in the money it was taken in.
func refundMinor(m dbgen.MaplePayment, amount int64) int64 {
	if !m.ChargedMinor.Valid || m.ChargedCurrency == ugx {
		return amount * accessMinorPerUGX
	}
	return m.ChargedMinor.Int64 * amount / m.AmountUgx
}

// sendRefund sends an approved refund back through the provider that took the payment and records it.
func (h *Handler) sendRefund(ctx context.Context, q *dbgen.Queries, payment, amount int64, reason string, approver int64) error {
	m, err := q.LockMaplePayment(ctx, payment)
	if err != nil {
		return err
	}
	refunder, err := h.refundable(m, amount, reason)
	if err != nil {
		return err
	}
	ref, err := refunder.Refund(ctx, m.GatewayRef.String, refundMinor(m, amount), m.ChargedCurrency)
	if err != nil {
		return refused{http.StatusBadGateway, "provider_failed", "The payment provider didn't take the refund. Try again shortly."}
	}
	if err := q.RefundMaplePayment(ctx, dbgen.RefundMaplePaymentParams{ID: m.ID, AmountUgx: amount, Reason: reason}); err != nil {
		return err
	}
	return q.AddMaplePaymentRefund(ctx, dbgen.AddMaplePaymentRefundParams{PaymentID: m.ID, AmountUgx: amount, Reason: reason,
		GatewayRef: ref, ByUser: pgtype.Int8{Int64: approver, Valid: true}})
}
