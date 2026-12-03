// Package videolessons serves a learner's video lessons (/learn/lessons): the recorded lessons of the
// classes they are enrolled in, each with its subject, class level, curriculum topic, number in its
// class, length and whether the learner attended it, and the page's hero picture from site_content
// 'video-lessons'. Read-only.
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
	Done    bool      `json:"done"`
}

// Pictures is site_content 'video-lessons' (PicturesKey): a site image key for the hero.
type Pictures struct {
	Hero *string `json:"hero"`
}

type Handler struct {
	pool        *pgxpool.Pool
	requireUser func(http.Handler) http.Handler
}

func NewHandler(pool *pgxpool.Pool, requireUser func(http.Handler) http.Handler) *Handler {
	return &Handler{pool: pool, requireUser: requireUser}
}

func (h *Handler) Mount(r chi.Router) {
	r.Group(func(r chi.Router) {
		r.Use(h.requireUser)
		r.Get(pathVideos, h.get)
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
	q := dbgen.New(h.pool)
	rows, err := q.LearnerVideoLessons(ctx, learner)
	if err != nil {
		return Hub{}, fmt.Errorf("read the video lessons: %w", err)
	}
	hero, err := heroPicture(ctx, q)
	if err != nil {
		return Hub{}, err
	}
	lessons := make([]Lesson, 0, len(rows))
	for _, l := range rows {
		lessons = append(lessons, Lesson{
			ID: l.ID, Title: l.Title, Subject: l.Subject, Level: l.Level, Topic: l.Topic,
			Number: l.Number, Seconds: l.Seconds, Added: l.Added.Time, Done: l.Done,
		})
	}
	return Hub{Hero: hero, Lessons: lessons}, nil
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
