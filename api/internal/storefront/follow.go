package storefront

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
)

const (
	followLimit  = 30
	followWindow = time.Minute
)

// ErrSelfFollow is a teacher following their own storefront.
var ErrSelfFollow = errors.New("a teacher can't follow themselves")

// Follow is whether the signed-in person follows the teacher.
type Follow struct {
	Following bool `json:"following"`
}

// teacherOf is the teacher behind a published storefront, as a visitor can open it.
func (s *PostgresStore) teacherOf(ctx context.Context, handle string) (int64, error) {
	if !validHandle.MatchString(handle) {
		return 0, ErrNotFound
	}
	var teacher int64
	err := s.pool.QueryRow(ctx, `SELECT s.user_id FROM teacher_storefronts s JOIN accounts_user u ON u.id = s.user_id AND u.is_active
		WHERE s.handle = $1 AND s.published`, handle).Scan(&teacher)
	if errors.Is(err, pgx.ErrNoRows) {
		return 0, ErrNotFound
	}
	if err != nil {
		return 0, fmt.Errorf("storefront %s: %w", handle, err)
	}
	return teacher, nil
}

// Following is whether user follows the teacher with this handle.
func (s *PostgresStore) Following(ctx context.Context, user int64, handle string) (bool, error) {
	teacher, err := s.teacherOf(ctx, handle)
	if err != nil {
		return false, err
	}
	var on bool
	if err := s.pool.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM teacher_follows WHERE follower_id = $1 AND teacher_id = $2)`,
		user, teacher).Scan(&on); err != nil {
		return false, fmt.Errorf("following %s: %w", handle, err)
	}
	return on, nil
}

// SetFollow starts (on) or stops following the teacher with this handle; doing either twice changes nothing.
func (s *PostgresStore) SetFollow(ctx context.Context, user int64, handle string, on bool) error {
	teacher, err := s.teacherOf(ctx, handle)
	if err != nil {
		return err
	}
	if teacher == user {
		return ErrSelfFollow
	}
	query := `INSERT INTO teacher_follows (follower_id, teacher_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`
	if !on {
		query = `DELETE FROM teacher_follows WHERE follower_id = $1 AND teacher_id = $2`
	}
	if _, err := s.pool.Exec(ctx, query, user, teacher); err != nil {
		return fmt.Errorf("follow %s: %w", handle, err)
	}
	return nil
}

// MountFollow mounts following a teacher from their storefront, for signed-in people.
func (h *Handler) MountFollow(r chi.Router, requireUser func(http.Handler) http.Handler) {
	r.Group(func(r chi.Router) {
		r.Use(requireUser)
		r.Get("/api/v1/storefronts/{handle}/follow/", h.following)
		r.With(identity.RateLimit(followLimit, followWindow)).Put("/api/v1/storefronts/{handle}/follow/", h.follow(true))
		r.With(identity.RateLimit(followLimit, followWindow)).Delete("/api/v1/storefronts/{handle}/follow/", h.follow(false))
	})
}

func (h *Handler) following(w http.ResponseWriter, r *http.Request) {
	on, err := h.store.Following(r.Context(), identity.UserFrom(r.Context()).ID, chi.URLParam(r, "handle"))
	answerFollow(w, on, err)
}

func (h *Handler) follow(on bool) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		err := h.store.SetFollow(r.Context(), identity.UserFrom(r.Context()).ID, chi.URLParam(r, "handle"), on)
		answerFollow(w, on, err)
	}
}

func answerFollow(w http.ResponseWriter, on bool, err error) {
	switch {
	case errors.Is(err, ErrNotFound):
		httpx.WriteError(w, http.StatusNotFound, "not_found", "We couldn't find that teacher.")
	case errors.Is(err, ErrSelfFollow):
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "You can't follow your own page.")
	case err != nil:
		slog.Error("storefront: follow", "err", err)
		httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Something went wrong. Please try again.")
	default:
		httpx.WriteJSON(w, http.StatusOK, Follow{Following: on})
	}
}
