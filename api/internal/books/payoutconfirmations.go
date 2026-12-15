package books

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"strconv"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// A teacher payout batch above DualApprovalPayout waits for the second approver it names (Edwin, 12 Dec 2026; phase
// 27f, maker-checker). The admin who asks for it pays nobody; only the named second approver can confirm it, which
// pays the teachers it covers who can still withdraw, or turn it down. The database keeps the two people apart.

const payoutAwaiting = "Awaiting 2nd"

// AwaitingBatch is a batch waiting for its second approver.
type AwaitingBatch struct {
	ID             int64     `json:"id"`
	Batch          string    `json:"batch"`
	Teachers       int       `json:"teachers"`
	Channel        string    `json:"channel"`
	TotalUGX       int64     `json:"total_ugx"`
	RequestedBy    string    `json:"requested_by"`
	RequestedAt    time.Time `json:"requested_at"`
	SecondApprover string    `json:"second_approver"`
	ForMe          bool      `json:"for_me"`
}

const awaitingBatchesSQL = `SELECT c.id, COALESCE(b.reference, ''), cardinality(c.teachers), c.channel, c.total_ugx,
		COALESCE(NULLIF(u.full_name, ''), u.email), c.requested_at, c.second_approver, c.second_approver_id = $1
	FROM teacher_payout_confirmations c
	JOIN accounts_user u ON u.id = c.requested_by
	LEFT JOIN teacher_payout_batches b ON b.id = c.batch_id
	WHERE c.status = 'Awaiting 2nd' AND ($2 = 0 OR c.id = $2)
	ORDER BY c.requested_at, c.id`

// awaitingBatches lists the batches waiting for a second approver (only the one asked for, when id isn't 0), each
// saying whether it waits for me.
func awaitingBatches(ctx context.Context, db dbgen.DBTX, me, id int64) ([]AwaitingBatch, error) {
	rows, err := db.Query(ctx, awaitingBatchesSQL, me, id)
	if err != nil {
		return nil, fmt.Errorf("the batches awaiting a second approver: %w", err)
	}
	defer rows.Close()
	out := []AwaitingBatch{}
	for rows.Next() {
		var a AwaitingBatch
		if err := rows.Scan(&a.ID, &a.Batch, &a.Teachers, &a.Channel, &a.TotalUGX, &a.RequestedBy, &a.RequestedAt, &a.SecondApprover, &a.ForMe); err != nil {
			return nil, fmt.Errorf("the batches awaiting a second approver: %w", err)
		}
		out = append(out, a)
	}
	return out, rows.Err()
}

// awaitSecondApprover records a batch above the limit as waiting for its second approver, and answers it as the page
// shows it.
func awaitSecondApprover(ctx context.Context, tx pgx.Tx, batch int64, teachers []int64, channel string, total, me int64, name string, approver int64) (*AwaitingBatch, error) {
	var waiting bool
	if err := tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM teacher_payout_confirmations WHERE batch_id = $1 AND status = 'Awaiting 2nd')`, batch).Scan(&waiting); err != nil {
		return nil, err
	}
	if batch != 0 && waiting {
		return nil, conflict("awaiting_2nd", "This batch is already waiting for its second approver.")
	}
	if teachers == nil {
		teachers = []int64{}
	}
	var id int64
	err := tx.QueryRow(ctx, `INSERT INTO teacher_payout_confirmations (batch_id, teachers, channel, total_ugx, requested_by, second_approver, second_approver_id)
		VALUES (NULLIF($1, 0), $2, $3, $4, $5, $6, $7) RETURNING id`, batch, teachers, channel, total, me, name, approver).Scan(&id)
	if err != nil {
		return nil, fmt.Errorf("the batch awaiting its second approver: %w", err)
	}
	list, err := awaitingBatches(ctx, tx, me, id)
	if err != nil || len(list) != 1 {
		return nil, errors.Join(err, errors.New("the batch awaiting its second approver went missing"))
	}
	return &list[0], nil
}

// pendingConfirmation is a batch waiting for its second approver, locked for a decision.
type pendingConfirmation struct {
	batch       string
	teachers    []int64
	channel     string
	requester   int64
	approver    int64
	approverFor string
}

// lockConfirmation locks the waiting batch for its named second approver, refusing anyone else.
func lockConfirmation(ctx context.Context, tx pgx.Tx, id, me int64) (pendingConfirmation, error) {
	var c pendingConfirmation
	var status string
	err := tx.QueryRow(ctx, `SELECT COALESCE(b.reference, ''), c.teachers, c.channel, c.requested_by, c.second_approver_id, c.second_approver, c.status
		FROM teacher_payout_confirmations c LEFT JOIN teacher_payout_batches b ON b.id = c.batch_id WHERE c.id = $1 FOR UPDATE OF c`, id).
		Scan(&c.batch, &c.teachers, &c.channel, &c.requester, &c.approver, &c.approverFor, &status)
	switch {
	case errors.Is(err, pgx.ErrNoRows):
		return c, refused{http.StatusNotFound, "not_found", "There is no such batch waiting."}
	case err != nil:
		return c, err
	case status != payoutAwaiting:
		return c, conflict("decided", fmt.Sprintf("That batch is already %s.", map[string]string{"Paid": "paid", "Rejected": "turned down"}[status]))
	case c.approver != me:
		return c, refused{http.StatusForbidden, "not_second_approver", fmt.Sprintf("Only %s, the second approver it names, can decide this batch.", c.approverFor)}
	}
	return c, nil
}

func confirmationID(w http.ResponseWriter, r *http.Request) (int64, bool) {
	id, err := strconv.ParseInt(chi.URLParam(r, "cid"), 10, 64)
	if err != nil || id <= 0 {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "There is no such batch waiting.")
		return 0, false
	}
	return id, true
}

// confirmTeacherBatch has the named second approver confirm a batch, which pays the teachers it covers who can
// still withdraw; the admin who asked for it is its payer.
func (h *Handler) confirmTeacherBatch(w http.ResponseWriter, r *http.Request) {
	id, ok := confirmationID(w, r)
	if !ok {
		return
	}
	me := identity.UserFrom(r.Context()).ID
	var out batchAnswer
	err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		ctx := r.Context()
		q := dbgen.New(tx)
		c, err := lockConfirmation(ctx, tx, id, me)
		if err != nil {
			return err
		}
		out = batchAnswer{Batch: c.batch, Channel: c.channel}
		batch, err := openBatch(ctx, q, c.batch)
		if err != nil {
			return err
		}
		payees, _, skipped, err := batchPayees(ctx, q, c.teachers, c.channel)
		if err != nil {
			return err
		}
		out.Skipped = skipped
		if err := h.payBatchNow(ctx, tx, q, payees, batch.ID, c.requester, me, c.approverFor, &out); err != nil {
			return err
		}
		_, err = tx.Exec(ctx, `UPDATE teacher_payout_confirmations SET status = 'Paid', decided_at = now() WHERE id = $1`, id)
		return err
	})
	if err != nil {
		fail(w, "confirm teacher batch", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}

// rejectTeacherBatch has the named second approver turn a batch down; it pays nobody.
func (h *Handler) rejectTeacherBatch(w http.ResponseWriter, r *http.Request) {
	id, ok := confirmationID(w, r)
	if !ok {
		return
	}
	me := identity.UserFrom(r.Context()).ID
	var out batchAnswer
	err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		c, err := lockConfirmation(r.Context(), tx, id, me)
		if err != nil {
			return err
		}
		out = batchAnswer{Batch: c.batch, Channel: c.channel}
		_, err = tx.Exec(r.Context(), `UPDATE teacher_payout_confirmations SET status = 'Rejected', decided_at = now() WHERE id = $1`, id)
		return err
	})
	if err != nil {
		fail(w, "reject teacher batch", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}
