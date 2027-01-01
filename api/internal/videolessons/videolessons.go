// Package videolessons serves a learner's video lessons (/learn/lessons): the recorded lessons of the
// classes they are enrolled in, each with its subject, class level, curriculum topic, number in its
// class, length, how far the learner has watched it (attending it counts as watching it all), who
// uploaded it and its views, likes, comments and rating; the lessons they saved to watch later or
// downloaded; each subject's topic quiz (its newest practice paper); and the page's hero picture from
// site_content 'video-lessons'. Learners keep their place in a lesson and save lessons here too.
package videolessons

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/access"
	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/site"
)

const (
	learnerRole = "student"
	pathVideos  = "/api/v1/learner/video-lessons/"
	// PicturesKey is the site_content key of the page's pictures.
	PicturesKey = "video-lessons"
)

// Hub is GET /api/v1/learner/video-lessons/.
type Hub struct {
	Hero    *string  `json:"hero"`
	Lessons []Lesson `json:"lessons"`
	Saved   Saved    `json:"saved"`
	Quizzes []Quiz   `json:"quizzes"`
}

type Lesson struct {
	ID      int64     `json:"id"`
	Title   string    `json:"title"`
	Subject string    `json:"subject"`
	Level   string    `json:"level"`
	Topic   string    `json:"topic"`
	Number  int64     `json:"number"`
	Seconds int64     `json:"seconds"`
	Added   time.Time `json:"added"`
	// Attended, or watched to the end.
	Done bool `json:"done"`
	// Seconds watched: all of it when done, else where the learner is.
	Watched     int64      `json:"watched"`
	LastWatched *time.Time `json:"last_watched"`
	// Who uploaded its recording, else its class's teacher.
	Uploader string   `json:"uploader"`
	Views    int64    `json:"views"`
	Likes    int64    `json:"likes"`
	Comments int64    `json:"comments"`
	Rating   *float64 `json:"rating"`
	// What its chalkboard thumbnail writes; empty when its recordings don't say.
	Board string `json:"board"`
}

// Saved is the lessons the learner saved, by list.
type Saved struct {
	Later      []int64 `json:"later"`
	Downloaded []int64 `json:"downloaded"`
}

// Quiz is a subject's topic quiz: its newest published practice paper.
type Quiz struct {
	Subject string `json:"subject"`
	Paper   int64  `json:"paper"`
}

// Pictures is site_content 'video-lessons' (PicturesKey): a site image key for the hero.
type Pictures struct {
	Hero *string `json:"hero"`
}

type Handler struct {
	pool        *pgxpool.Pool
	gate        *access.Gate
	requireUser func(http.Handler) http.Handler
}

func NewHandler(pool *pgxpool.Pool, requireUser func(http.Handler) http.Handler) *Handler {
	return &Handler{pool: pool, gate: access.NewGate(pool), requireUser: requireUser}
}

func (h *Handler) Mount(r chi.Router) {
	r.Group(func(r chi.Router) {
		r.Use(h.requireUser)
		r.Get(pathVideos, h.get)
		r.Get(pathVideos+"recordings/", h.listRecordings)
		r.Put(pathVideos+"{id}/progress/", h.keepPlace)
		r.Put(pathVideos+"{id}/saved/{list}/", h.save)
		r.Delete(pathVideos+"{id}/saved/{list}/", h.unsave)
	})
}

func (h *Handler) get(w http.ResponseWriter, r *http.Request) {
	user := identity.UserFrom(r.Context())
	if user.Role != learnerRole {
		httpx.WriteError(w, http.StatusForbidden, "forbidden", "Video lessons are for learners.")
		return
	}
	hub, err := h.hub(r.Context(), user.ID)
	if err != nil {
		if !errors.Is(err, context.Canceled) {
			slog.Error("video lessons", "err", err)
		}
		httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Something went wrong. Please try again.")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, hub)
}

func (h *Handler) hub(ctx context.Context, learner int64) (Hub, error) {
	lessons, err := h.lessons(ctx, learner)
	if err != nil {
		return Hub{}, err
	}
	hero, err := heroPicture(ctx, dbgen.New(h.pool))
	if err != nil {
		return Hub{}, err
	}
	saved, err := h.saved(ctx, learner)
	if err != nil {
		return Hub{}, err
	}
	quizzes, err := h.quizzes(ctx, lessons)
	if err != nil {
		return Hub{}, err
	}
	return Hub{Hero: hero, Lessons: lessons, Saved: saved, Quizzes: quizzes}, nil
}

// heroPicture is the page's hero as an asset URL, or none when Maple hasn't stored one.
func heroPicture(ctx context.Context, q *dbgen.Queries) (*string, error) {
	body, err := q.SiteContent(ctx, PicturesKey)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("read the video lesson pictures: %w", err)
	}
	var p Pictures
	if err := json.Unmarshal(body, &p); err != nil {
		return nil, fmt.Errorf("read the video lesson pictures: %w", err)
	}
	if p.Hero == nil || *p.Hero == "" {
		return nil, nil
	}
	u := site.AssetURL(*p.Hero)
	return &u, nil
}
