package livesessions

import (
	"context"
	"fmt"
	"log/slog"
	"net/http"
	"time"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
)

// teamsMeeting has Maple make the session's Microsoft Teams meeting and use it as the room link
// (docs/live-classes-teams.md, TM2). Only the class's teacher or the school's leaders may.
func (h *Handler) teamsMeeting(w http.ResponseWriter, r *http.Request) {
	v, ok := h.viewer(w, r)
	if !ok {
		return
	}
	s, ok := h.runSession(w, r, v, pathID(r))
	if !ok {
		return
	}
	if h.teams == nil || !h.teams.Enabled() {
		httpx.WriteError(w, http.StatusServiceUnavailable, "not_configured",
			"Maple isn't connected to Microsoft Teams yet. Create a Teams meeting and paste its link.")
		return
	}
	if s.ScheduledStart == nil {
		badRequest(w, "Set the session's start time before making its Teams meeting.")
		return
	}
	start := *s.ScheduledStart
	end := start.Add(time.Duration(s.DurationMinutes) * time.Minute)
	m, err := h.teams.CreateMeeting(r.Context(), meetingSubject(s), start, end)
	if err != nil {
		slog.ErrorContext(r.Context(), "make teams meeting", "session", s.ID, "err", err)
		httpx.WriteError(w, http.StatusBadGateway, "teams_unavailable",
			"Microsoft Teams didn't make the meeting. Try again, or paste a Teams link instead.")
		return
	}
	if err := h.store.SetMeeting(r.Context(), s.ID, m.JoinURL, microsoftTeams, m.ID); err != nil {
		serverError(w, "save teams meeting", err)
		return
	}
	h.respondSession(w, r, v, s.ID, http.StatusOK)
}

// meetingSubject names the meeting after the subject and the lesson, as learners see it in Maple.
func meetingSubject(s Session) string {
	if s.Subject == "" {
		return s.Title
	}
	return s.Subject + ": " + s.Title
}

// SetMeeting stores a meeting Maple made as the session's room link.
func (s *PostgresStore) SetMeeting(ctx context.Context, sessionID int64, link, provider, eventID string) error {
	_, err := s.pool.Exec(ctx, `UPDATE live_sessions_livesession
		SET meeting_link = $2, provider = $3, provider_event_id = $4 WHERE id = $1`,
		sessionID, link, provider, eventID)
	if err != nil {
		return fmt.Errorf("set meeting: %w", err)
	}
	return nil
}
