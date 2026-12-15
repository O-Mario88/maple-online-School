package command

// Maple Command › System Operations' controls: an admin moves an incident on from investigating to monitoring to
// resolved, with their name in its trail, and requeues the failed jobs. Maple has no job queue of its own yet, so a
// retry moves the recorded failed jobs into the pending count; nothing else runs.

import (
	"errors"
	"fmt"
	"net/http"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

const incidentResolved = "Resolved"

// incidentNext is the step after each, as the design moves them.
var incidentNext = map[string]string{"Investigating": "Monitoring", "Monitoring": incidentResolved}

type opsStepAnswer struct {
	Ref    string `json:"ref"`
	Status string `json:"status"`
}

type opsRetryAnswer struct {
	Requeued int64 `json:"requeued"`
	Pending  int64 `json:"pending"`
}

// advanceIncident moves an incident to its next step; a resolved one stays resolved.
func (h *Handler) advanceIncident(w http.ResponseWriter, r *http.Request) {
	ref := chi.URLParam(r, "ref")
	var answer opsStepAnswer
	err := h.inTx(r.Context(), func(q *dbgen.Queries) error {
		inc, err := q.LockOpsIncident(r.Context(), ref)
		if errors.Is(err, pgx.ErrNoRows) {
			return refused{http.StatusNotFound, "not_found", "There is no such incident."}
		}
		if err != nil {
			return fmt.Errorf("lock incident: %w", err)
		}
		next, ok := incidentNext[inc.Status]
		if !ok {
			return refused{http.StatusConflict, "already_resolved", inc.Ref + " is already resolved."}
		}
		by, err := adminName(r.Context(), q, r)
		if err != nil {
			return err
		}
		if err := q.SetOpsIncidentStatus(r.Context(), dbgen.SetOpsIncidentStatusParams{Status: next, ID: inc.ID}); err != nil {
			return fmt.Errorf("move incident: %w", err)
		}
		me := identity.UserFrom(r.Context()).ID
		if err := q.AddOpsIncidentStep(r.Context(), dbgen.AddOpsIncidentStepParams{
			IncidentID: inc.ID, FromStatus: inc.Status, ToStatus: next, ByUser: pgtype.Int8{Int64: me, Valid: true}, ByName: by,
		}); err != nil {
			return fmt.Errorf("record the step: %w", err)
		}
		answer = opsStepAnswer{Ref: inc.Ref, Status: next}
		return nil
	})
	if err != nil {
		fail(w, "advance incident", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, answer)
}

// retryFailedJobs moves every failed job into the pending count.
func (h *Handler) retryFailedJobs(w http.ResponseWriter, r *http.Request) {
	var answer opsRetryAnswer
	err := h.inTx(r.Context(), func(q *dbgen.Queries) error {
		failed, err := q.LockOpsReading(r.Context(), "jobs_failed")
		if errors.Is(err, pgx.ErrNoRows) || (err == nil && failed <= 0) {
			return refused{http.StatusConflict, "nothing_failed", "No failed jobs to retry."}
		}
		if err != nil {
			return fmt.Errorf("lock failed jobs: %w", err)
		}
		pending, err := q.LockOpsReading(r.Context(), "jobs_pending")
		if err != nil && !errors.Is(err, pgx.ErrNoRows) {
			return fmt.Errorf("lock pending jobs: %w", err)
		}
		if errors.Is(err, pgx.ErrNoRows) {
			return refused{http.StatusConflict, "no_queue", "The job queue hasn't been read yet."}
		}
		if err := q.SetOpsReading(r.Context(), dbgen.SetOpsReadingParams{Value: pending + failed, Measure: "jobs_pending"}); err != nil {
			return fmt.Errorf("requeue: %w", err)
		}
		if err := q.SetOpsReading(r.Context(), dbgen.SetOpsReadingParams{Value: 0, Measure: "jobs_failed"}); err != nil {
			return fmt.Errorf("clear failed: %w", err)
		}
		answer = opsRetryAnswer{Requeued: int64(failed), Pending: int64(pending + failed)}
		return nil
	})
	if err != nil {
		fail(w, "retry failed jobs", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, answer)
}
