package books

// What Maple's admins do on the payouts page: approve a payout (two different admins for a large or high-risk one),
// hold or reject it, approve several at once, schedule the approved ones for the evening run, try a failed transfer
// again, and move a dispute towards resolution. Each answers what it changed, or the rule it broke in its own words.

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

const (
	payoutApproved    = "Approved"
	payoutHeld        = "Held"
	payoutRejected    = "Rejected"
	payoutScheduled   = "Scheduled"
	transferRetrying  = "Retrying"
	transferManual    = "Manual Review"
	transferQueued    = "Processing"
	maxBulkApprovals  = 200
	disputeResolved   = "Resolved"
	payoutNotFoundMsg = "There is no such payout."
)

// nextDisputeStep is where each dispute status leads.
var nextDisputeStep = map[string]string{"Open": "Under Review", "Under Review": "Investigating", "Investigating": disputeResolved}

type approveIn struct {
	As string `json:"as"`
}

// payoutApprover is the signed-in admin's name; an approval in anyone else's name is refused.
func payoutApprover(ctx context.Context, q *dbgen.Queries, me int64, as string) (string, error) {
	names, err := q.MapleAdminNames(ctx, me)
	if err != nil {
		return "", err
	}
	if len(names) == 0 {
		return "", refused{http.StatusForbidden, "forbidden", "Only Maple's admins approve payouts."}
	}
	if as = strings.TrimSpace(as); as != "" && as != names[0] {
		return "", refused{http.StatusForbidden, "not_you", fmt.Sprintf("You approve as yourself. %s has to sign in to approve.", as)}
	}
	return names[0], nil
}

// approveOne records me's approval of the payout; one big or high-risk payout waits for a second, different admin.
func approveOne(ctx context.Context, q *dbgen.Queries, p dbgen.PayoutRequestForUpdateRow, me int64, name string) error {
	switch p.Status {
	case payoutApproved, payoutScheduled, "Disbursed":
		return refused{http.StatusConflict, "approved", fmt.Sprintf("%s's payout is already approved.", p.Teacher)}
	case payoutRejected:
		return refused{http.StatusConflict, "rejected", fmt.Sprintf("%s's payout was rejected.", p.Teacher)}
	}
	approvals, err := q.PayoutApprovers(ctx, p.ID)
	if err != nil {
		return err
	}
	for _, a := range approvals {
		if a.ByUserID == me {
			return refused{http.StatusConflict, "already_approved", "You already approved this payout. The second approval must come from a different admin."}
		}
	}
	if err := q.AddPayoutApproval(ctx, dbgen.AddPayoutApprovalParams{RequestID: p.ID, ByUserID: me, ByName: name}); err != nil {
		return err
	}
	status := payoutApproved
	if needsTwoAdmins(p.AmountUgx, p.Risk) && len(approvals)+1 < 2 {
		status = payoutWaiting
	}
	return q.SetPayoutRequestStatus(ctx, dbgen.SetPayoutRequestStatusParams{ID: p.ID, Status: status, DecidedBy: pgtype.Int8{Int64: me, Valid: true}})
}

func lockPayout(ctx context.Context, q *dbgen.Queries, ref string) (dbgen.PayoutRequestForUpdateRow, error) {
	p, err := q.PayoutRequestForUpdate(ctx, ref)
	if errors.Is(err, pgx.ErrNoRows) {
		return p, refused{http.StatusNotFound, "not_found", payoutNotFoundMsg}
	}
	return p, err
}

// answerPayout answers the payout as the queue lists it.
func (h *Handler) answerPayout(w http.ResponseWriter, r *http.Request, ref string) {
	rows, err := dbgen.New(h.pool).PayoutQueue(r.Context())
	if err != nil {
		fail(w, "payout", err)
		return
	}
	for _, p := range rows {
		if p.Reference == ref {
			httpx.WriteJSON(w, http.StatusOK, map[string]any{"payout": queuedOf(p)})
			return
		}
	}
	var out struct {
		Reference string `json:"reference"`
		Status    string `json:"status"`
	}
	if err := h.pool.QueryRow(r.Context(), `SELECT reference, status FROM command_payout_requests WHERE reference = $1`, ref).Scan(&out.Reference, &out.Status); err != nil {
		fail(w, "payout", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"payout": out})
}

func (h *Handler) approvePayout(w http.ResponseWriter, r *http.Request) {
	var in approveIn
	if r.ContentLength > 0 {
		if err := httpx.DecodeJSON(r, &in); err != nil {
			httpx.WriteError(w, http.StatusBadRequest, "invalid", "Say who is approving.")
			return
		}
	}
	ref, me := chi.URLParam(r, "ref"), identity.UserFrom(r.Context()).ID
	err := h.inTx(r.Context(), func(q *dbgen.Queries) error {
		name, err := payoutApprover(r.Context(), q, me, in.As)
		if err != nil {
			return err
		}
		p, err := lockPayout(r.Context(), q, ref)
		if err != nil {
			return err
		}
		return approveOne(r.Context(), q, p, me, name)
	})
	if err != nil {
		fail(w, "approve payout", err)
		return
	}
	h.answerPayout(w, r, ref)
}

// decidePayout holds or rejects a payout that hasn't gone to a run.
func (h *Handler) decidePayout(w http.ResponseWriter, r *http.Request, status string) {
	ref, me := chi.URLParam(r, "ref"), identity.UserFrom(r.Context()).ID
	err := h.inTx(r.Context(), func(q *dbgen.Queries) error {
		p, err := lockPayout(r.Context(), q, ref)
		if err != nil {
			return err
		}
		switch p.Status {
		case payoutScheduled, "Disbursed":
			return refused{http.StatusConflict, "scheduled", fmt.Sprintf("%s's payout is already going out in a run.", p.Teacher)}
		case payoutRejected:
			return refused{http.StatusConflict, "rejected", fmt.Sprintf("%s's payout was rejected.", p.Teacher)}
		}
		return q.SetPayoutRequestStatus(r.Context(), dbgen.SetPayoutRequestStatusParams{ID: p.ID, Status: status, DecidedBy: pgtype.Int8{Int64: me, Valid: true}})
	})
	if err != nil {
		fail(w, "decide payout", err)
		return
	}
	h.answerPayout(w, r, ref)
}

func (h *Handler) holdPayout(w http.ResponseWriter, r *http.Request) {
	h.decidePayout(w, r, payoutHeld)
}
func (h *Handler) rejectPayout(w http.ResponseWriter, r *http.Request) {
	h.decidePayout(w, r, payoutRejected)
}

type bulkApproveIn struct {
	References []string `json:"references"`
	As         string   `json:"as"`
}

// approvePayouts approves each payout listed: those that need a second admin wait for one, and those the admin
// can't approve (already approved by them, approved, or rejected) are skipped.
func (h *Handler) approvePayouts(w http.ResponseWriter, r *http.Request) {
	var in bulkApproveIn
	if err := httpx.DecodeJSON(r, &in); err != nil || len(in.References) == 0 || len(in.References) > maxBulkApprovals {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Tick the payouts to approve first.")
		return
	}
	me := identity.UserFrom(r.Context()).ID
	var approved, waiting, skipped int
	err := h.inTx(r.Context(), func(q *dbgen.Queries) error {
		name, err := payoutApprover(r.Context(), q, me, in.As)
		if err != nil {
			return err
		}
		for _, ref := range in.References {
			p, err := lockPayout(r.Context(), q, ref)
			if err != nil {
				return err
			}
			err = approveOne(r.Context(), q, p, me, name)
			var no refused
			switch {
			case errors.As(err, &no):
				skipped++
				continue
			case err != nil:
				return err
			}
			if needsTwoAdmins(p.AmountUgx, p.Risk) && p.Status == payoutPending {
				waiting++
			} else {
				approved++
			}
		}
		return nil
	})
	if err != nil {
		fail(w, "approve payouts", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]int{"approved": approved, "waiting": waiting, "skipped": skipped})
}

// nextRun is the next evening disbursement run after now.
func nextRun(now time.Time) time.Time {
	y, m, d := now.In(eat).Date()
	run := time.Date(y, m, d, payoutRunHour, 0, 0, 0, eat)
	if !now.Before(run) {
		run = run.AddDate(0, 0, 1)
	}
	return run
}

// scheduleDisbursement puts every approved payout in the next evening run.
func (h *Handler) scheduleDisbursement(w http.ResponseWriter, r *http.Request) {
	me := identity.UserFrom(r.Context()).ID
	run := nextRun(h.now())
	var scheduled int
	var total int64
	err := h.inTx(r.Context(), func(q *dbgen.Queries) error {
		if err := q.LockPayoutTransfers(r.Context()); err != nil {
			return err
		}
		approved, err := q.ApprovedPayoutsForUpdate(r.Context())
		if err != nil {
			return err
		}
		if len(approved) == 0 {
			return refused{http.StatusConflict, "nothing_approved", "Nothing approved yet to disburse."}
		}
		day := run.In(eat).Format("20060102")
		next, err := q.NextPayoutNumbers(r.Context(), day)
		if err != nil {
			return err
		}
		for i, p := range approved {
			if err := q.AddPayoutTransfer(r.Context(), dbgen.AddPayoutTransferParams{
				Txn: fmt.Sprintf("TXN-%06d", next.Txn+int64(i)), Reference: fmt.Sprintf("PAY-%s-%03d", day, int(next.Seq)+i),
				RequestID: pgtype.Int8{Int64: p.ID, Valid: true}, AmountUgx: p.AmountUgx, Method: p.Method, Destination: p.Destination,
				Status: transferQueued, RunAt: stamp(run), CreatedBy: pgtype.Int8{Int64: me, Valid: true},
			}); err != nil {
				return err
			}
			if err := q.SetPayoutRequestStatus(r.Context(), dbgen.SetPayoutRequestStatusParams{ID: p.ID, Status: payoutScheduled, DecidedBy: pgtype.Int8{Int64: me, Valid: true}}); err != nil {
				return err
			}
			total += p.AmountUgx
		}
		scheduled = len(approved)
		return nil
	})
	if err != nil {
		fail(w, "schedule disbursement", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"scheduled": scheduled, "amount_ugx": total, "run_at": run})
}

// retryWait is how long a failed transfer waits before its next try, after attempts tries.
func retryWait(attempts int32) time.Duration {
	return time.Duration(payoutRetryBaseMinutes<<max(attempts-1, 0)) * time.Minute
}

// retryTransfer tries a failed transfer again later, waiting longer each time; after its last try a person takes it.
func (h *Handler) retryTransfer(w http.ResponseWriter, r *http.Request) {
	txn := chi.URLParam(r, "txn")
	var out map[string]any
	err := h.inTx(r.Context(), func(q *dbgen.Queries) error {
		t, err := q.PayoutTransferForUpdate(r.Context(), txn)
		if errors.Is(err, pgx.ErrNoRows) {
			return refused{http.StatusNotFound, "not_found", "There is no such transfer."}
		}
		if err != nil {
			return err
		}
		switch t.Status {
		case transferManual:
			return refused{http.StatusConflict, "manual_review", fmt.Sprintf("%s failed %d times and is with a person now.", txn, MaxPayoutAttempts)}
		case transferQueued, "Completed":
			return refused{http.StatusConflict, "not_failed", fmt.Sprintf("%s hasn't failed.", txn)}
		}
		if t.Attempts >= MaxPayoutAttempts {
			out = map[string]any{"txn": txn, "attempts": t.Attempts, "status": transferManual, "wait_minutes": 0}
			return q.SetPayoutTransferRetry(r.Context(), dbgen.SetPayoutTransferRetryParams{ID: t.ID, Status: transferManual, Attempts: t.Attempts, RunAt: stamp(h.now())})
		}
		wait := retryWait(t.Attempts)
		out = map[string]any{"txn": txn, "attempts": t.Attempts + 1, "status": transferRetrying, "wait_minutes": int(wait.Minutes())}
		return q.SetPayoutTransferRetry(r.Context(), dbgen.SetPayoutTransferRetryParams{ID: t.ID, Status: transferRetrying, Attempts: t.Attempts + 1, RunAt: stamp(h.now().Add(wait))})
	})
	if err != nil {
		fail(w, "retry transfer", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}

// advanceDispute moves a dispute to its next step: under review, investigating, then resolved.
func (h *Handler) advanceDispute(w http.ResponseWriter, r *http.Request) {
	ref, me := chi.URLParam(r, "ref"), identity.UserFrom(r.Context()).ID
	var status string
	err := h.inTx(r.Context(), func(q *dbgen.Queries) error {
		d, err := q.PayoutDisputeForUpdate(r.Context(), ref)
		if errors.Is(err, pgx.ErrNoRows) {
			return refused{http.StatusNotFound, "not_found", "There is no such dispute."}
		}
		if err != nil {
			return err
		}
		next, ok := nextDisputeStep[d.Status]
		if !ok {
			return refused{http.StatusConflict, "resolved", fmt.Sprintf("%s is already resolved.", ref)}
		}
		status = next
		return q.SetPayoutDisputeStatus(r.Context(), dbgen.SetPayoutDisputeStatusParams{ID: d.ID, Status: next, UpdatedBy: pgtype.Int8{Int64: me, Valid: true}})
	})
	if err != nil {
		fail(w, "advance dispute", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]string{"reference": ref, "status": status})
}
