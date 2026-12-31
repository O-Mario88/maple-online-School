package livesessions

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"slices"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
)

// What may still change about a lesson, so a missed one stays missed (Edwin, 21 Dec 2026): it completes itself from
// its recording (lessoncompletion), and once its time has come its teacher can't move, shorten or cancel it.

const (
	completesItself = "A lesson completes itself once its recording of 30 minutes or more is in Recorded Lessons."
	alreadyComplete = "This lesson is complete, so its time and status stay as they are."
	timeHasCome     = "This lesson's time has come, so it can't be moved or cancelled. Schedule a new lesson instead."
	notStarted      = "This class hasn't started yet. You can cancel or move it instead."
)

// leads is whether the viewer leads the class's school without teaching the class: they may correct a past lesson.
func (v Viewer) leads(school, teacher int64) bool {
	return teacher != v.UserID && slices.Contains(v.Leaders, school)
}

func sameTime(a, b *time.Time) bool {
	return (a == nil && b == nil) || (a != nil && b != nil && a.Equal(*b))
}

// changeProblem says why s can't become d at now, or "" when it can.
func changeProblem(s Session, d Draft, leads bool, now time.Time) string {
	timeOrStatus := d.Status != s.Status || d.DurationMinutes != s.DurationMinutes || !sameTime(d.ScheduledStart, s.ScheduledStart)
	switch {
	case !timeOrStatus:
		return ""
	case s.Status == "completed":
		return alreadyComplete
	case d.Status == "completed":
		return completesItself
	case !leads && s.ScheduledStart != nil && !now.Before(*s.ScheduledStart):
		return timeHasCome
	case !leads && d.Status == "scheduled" && d.ScheduledStart != nil && !sameTime(d.ScheduledStart, s.ScheduledStart) && !now.Before(*d.ScheduledStart):
		return timeGoneBy
	}
	return ""
}

// endSession is POST .../{id}/end/: whoever runs the class ends it, which closes its room and frees their time.
func (h *Handler) endSession(w http.ResponseWriter, r *http.Request) {
	v, ok := h.viewer(w, r)
	if !ok {
		return
	}
	s, ok := h.runSession(w, r, v, pathID(r))
	if !ok {
		return
	}
	now := time.Now()
	switch {
	case s.Status != "scheduled":
		httpx.WriteError(w, http.StatusConflict, "not_running", joinProblem(s, now))
		return
	case s.ScheduledStart == nil || now.Before(*s.ScheduledStart):
		httpx.WriteError(w, http.StatusConflict, "not_started", notStarted)
		return
	}
	if err := h.store.EndSession(r.Context(), s.ID); err != nil {
		serverError(w, "end session", err)
		return
	}
	h.respondSession(w, r, v, s.ID, http.StatusOK)
}

// EndSession keeps when the class first ended and frees its reserved time.
func (s *PostgresStore) EndSession(ctx context.Context, sessionID int64) error {
	return pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		err := tx.QueryRow(ctx, `UPDATE live_sessions_livesession SET ended_at = now()
			WHERE id = $1 AND ended_at IS NULL AND status = 'scheduled' RETURNING id`, sessionID).Scan(&sessionID)
		if errors.Is(err, pgx.ErrNoRows) {
			return nil
		}
		if err != nil {
			return fmt.Errorf("end live class %d: %w", sessionID, err)
		}
		if err := s.q.WithTx(tx).ReleaseLiveSlot(ctx, pgtype.Int8{Int64: sessionID, Valid: true}); err != nil {
			return fmt.Errorf("free time: %w", err)
		}
		return nil
	})
}
