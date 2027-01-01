package videolessons

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"strconv"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
)

const (
	listLater      = "later"
	listDownloaded = "downloaded"
)

// placeIn is PUT …/{id}/progress/: where the learner is in the lesson, in seconds from the start, and how long the app
// held it before it could be sent.
type placeIn struct {
	Seconds *int64 `json:"seconds"`
	HeldMs  int64  `json:"held_ms"`
}

func serverError(w http.ResponseWriter, what string, err error) {
	if !errors.Is(err, context.Canceled) {
		slog.Error(what, "err", err)
	}
	httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Something went wrong. Please try again.")
}

// learnersLesson is the learner and the lesson the address names with its length, having answered the
// request itself when the caller isn't a learner or the lesson isn't one of theirs.
func (h *Handler) learnersLesson(w http.ResponseWriter, r *http.Request) (learner, lesson, seconds int64, ok bool) {
	user := identity.UserFrom(r.Context())
	if user.Role != learnerRole {
		httpx.WriteError(w, http.StatusForbidden, "forbidden", "Video lessons are for learners.")
		return 0, 0, 0, false
	}
	lesson, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	if err != nil {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "There's no such lesson.")
		return 0, 0, 0, false
	}
	seconds, found, err := h.lessonSeconds(r.Context(), user.ID, lesson)
	if err != nil {
		serverError(w, "video lesson", err)
		return 0, 0, 0, false
	}
	if !found {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "There's no such lesson in your classes.")
		return 0, 0, 0, false
	}
	return user.ID, lesson, seconds, true
}

// keepPlace keeps where the learner is in a lesson; reaching its end finishes it, for good. One sent late doesn't replace
// a place they reached since, on another device.
func (h *Handler) keepPlace(w http.ResponseWriter, r *http.Request) {
	var in placeIn
	if err := httpx.DecodeJSON(r, &in); err != nil || in.Seconds == nil || *in.Seconds < 0 || in.HeldMs < 0 {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Say where you are in the lesson, in seconds from the start.")
		return
	}
	learner, lesson, length, ok := h.learnersLesson(w, r)
	if !ok {
		return
	}
	at := min(*in.Seconds, length)
	if _, err := h.pool.Exec(r.Context(), `
		INSERT INTO lesson_watch_progress AS kept (user_id, lesson_id, seconds, completed, watched_at)
		VALUES ($1, $2, $3, $4, now() - make_interval(secs => $5))
		ON CONFLICT (user_id, lesson_id) DO UPDATE SET
		  seconds = CASE WHEN EXCLUDED.watched_at >= kept.watched_at THEN EXCLUDED.seconds ELSE kept.seconds END,
		  completed = kept.completed OR EXCLUDED.completed, watched_at = greatest(kept.watched_at, EXCLUDED.watched_at)`,
		learner, lesson, at, at >= length, httpx.HeldSeconds(in.HeldMs)); err != nil {
		serverError(w, "keep the place in a video lesson", err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// savedList is the list the address names, having answered 404 when there's no such list.
func savedList(w http.ResponseWriter, r *http.Request) (string, bool) {
	list := chi.URLParam(r, "list")
	if list != listLater && list != listDownloaded {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Lessons are saved to watch later or downloaded.")
		return "", false
	}
	return list, true
}

func (h *Handler) save(w http.ResponseWriter, r *http.Request) {
	list, ok := savedList(w, r)
	if !ok {
		return
	}
	learner, lesson, _, ok := h.learnersLesson(w, r)
	if !ok {
		return
	}
	if _, err := h.pool.Exec(r.Context(), `INSERT INTO lesson_saves (user_id, lesson_id, list) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`,
		learner, lesson, list); err != nil {
		serverError(w, "save a video lesson", err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *Handler) unsave(w http.ResponseWriter, r *http.Request) {
	list, ok := savedList(w, r)
	if !ok {
		return
	}
	learner, lesson, _, ok := h.learnersLesson(w, r)
	if !ok {
		return
	}
	if _, err := h.pool.Exec(r.Context(), `DELETE FROM lesson_saves WHERE user_id = $1 AND lesson_id = $2 AND list = $3`,
		learner, lesson, list); err != nil {
		serverError(w, "unsave a video lesson", err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
