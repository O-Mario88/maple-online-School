package storefront

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
)

// Online now on a teacher's page (Edwin, 18 Dec 2026): only while the teacher has Maple open. The app reports
// every heartbeat while it is open and in front, and leaves when it goes to the background or the teacher signs
// out; a teacher is online while their last report is younger than onlineWindow.

const (
	// The app reports every 30 seconds; this allows one late report.
	onlineWindow = 75 * time.Second
	// Counted per network, and a school's teachers share one: two reports a minute for each of 300 people.
	presenceLimit  = 600
	presenceWindow = time.Minute
)

// Presence is whether the teacher has Maple open now.
type Presence struct {
	Online bool `json:"online"`
}

// online is whether the person reported in within the window.
func (s *PostgresStore) online(ctx context.Context, user int64) (bool, error) {
	var on bool
	err := s.pool.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM user_presence WHERE user_id = $1 AND seen_at > now() - $2::interval)`,
		user, fmt.Sprintf("%d seconds", int(onlineWindow.Seconds()))).Scan(&on)
	if err != nil {
		return false, fmt.Errorf("presence: %w", err)
	}
	return on, nil
}

// Report marks the person as having Maple open now.
func (s *PostgresStore) Report(ctx context.Context, user int64) error {
	_, err := s.pool.Exec(ctx, `INSERT INTO user_presence (user_id, seen_at) VALUES ($1, now())
		ON CONFLICT (user_id) DO UPDATE SET seen_at = now()`, user)
	if err != nil {
		return fmt.Errorf("report presence: %w", err)
	}
	return nil
}

// Leave marks the person as gone at once.
func (s *PostgresStore) Leave(ctx context.Context, user int64) error {
	if _, err := s.pool.Exec(ctx, `DELETE FROM user_presence WHERE user_id = $1`, user); err != nil {
		return fmt.Errorf("leave presence: %w", err)
	}
	return nil
}

// TeacherOnline is whether the teacher behind a published storefront has Maple open now.
func (s *PostgresStore) TeacherOnline(ctx context.Context, handle string) (Presence, error) {
	teacher, err := s.teacherOf(ctx, handle)
	if err != nil {
		return Presence{}, err
	}
	on, err := s.online(ctx, teacher)
	return Presence{Online: on}, err
}

// MountPresence mounts the app's reports and a teacher page's Online now.
func (h *Handler) MountPresence(r chi.Router, requireUser func(http.Handler) http.Handler) {
	r.Get("/api/v1/storefronts/{handle}/presence/", h.presence)
	r.Group(func(r chi.Router) {
		r.Use(requireUser, identity.RateLimit(presenceLimit, presenceWindow))
		r.Put("/api/v1/presence/", h.report)
		r.Delete("/api/v1/presence/", h.leave)
	})
}

func (h *Handler) presence(w http.ResponseWriter, r *http.Request) {
	p, err := h.store.TeacherOnline(r.Context(), chi.URLParam(r, "handle"))
	switch {
	case errors.Is(err, ErrNotFound):
		httpx.WriteError(w, http.StatusNotFound, "not_found", "We couldn't find that teacher.")
	case err != nil:
		presenceError(w, err)
	default:
		httpx.WriteJSON(w, http.StatusOK, p)
	}
}

func (h *Handler) report(w http.ResponseWriter, r *http.Request) {
	if err := h.store.Report(r.Context(), identity.UserFrom(r.Context()).ID); err != nil {
		presenceError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *Handler) leave(w http.ResponseWriter, r *http.Request) {
	if err := h.store.Leave(r.Context(), identity.UserFrom(r.Context()).ID); err != nil {
		presenceError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func presenceError(w http.ResponseWriter, err error) {
	slog.Error("storefront: presence", "err", err)
	httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Something went wrong. Please try again.")
}
