package site

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/safety"
)

// Views, ratings and comments on Maple Shorts (Edwin, 18 Dec 2026: "Add the view counts, ratings and comments.
// and they should be swiped just like Youtube shorts or facebook reels."). The design's rail rates a short with
// like and dislike. Anyone may watch and read; rating and commenting need an account, and a comment is held to
// the same safety check as messages between learners and teachers. What a clip gathered before these records is
// brought forward (maple_brought_forward, page "shorts").

const (
	shortsForwardPage = "shorts"
	// Counted per network, and a school shares one: a view every two seconds for each of 300 learners is plenty.
	viewLimit  = 600
	writeLimit = 20
	// The newest comments a short's sheet lists.
	commentsShown = 50
	// What a comment says when its writer's account has no name.
	unnamed = "Maple member"
)

// Counts is how often a short was watched, liked and commented on.
type Counts struct{ Views, Likes, Comments int64 }

// Reaction is a short's likes after a rating, and the rater's own: 1 like, -1 dislike, 0 none.
type Reaction struct {
	Likes int64 `json:"likes"`
	Mine  int   `json:"mine"`
}

// MyReactions is which shorts the person liked and disliked.
type MyReactions struct {
	Liked    []string `json:"liked"`
	Disliked []string `json:"disliked"`
}

// ShortComment is one comment as everyone sees it: only a first name and an initial, since learners are children.
type ShortComment struct {
	ID     int64     `json:"id"`
	Author string    `json:"author"`
	Body   string    `json:"body"`
	At     time.Time `json:"at"`
}

// ShortComments is a short's comment count, brought-forward ones included, and its newest stored comments.
type ShortComments struct {
	Count    int64          `json:"count"`
	Comments []ShortComment `json:"comments"`
}

// Engagement keeps the views, ratings and comments.
type Engagement interface {
	View(ctx context.Context, short string) error
	React(ctx context.Context, user int64, short string, value int) (Reaction, error)
	Reactions(ctx context.Context, user int64) (MyReactions, error)
	Comments(ctx context.Context, short string) (ShortComments, error)
	Comment(ctx context.Context, user int64, short, body string) (ShortComment, error)
}

// shortName is a first name and the last name's initial: "Daniel Okello" is "Daniel O.".
func shortName(full string) string {
	words := strings.Fields(full)
	switch len(words) {
	case 0:
		return unnamed
	case 1:
		return words[0]
	}
	last, _ := utf8.DecodeRuneInString(words[len(words)-1])
	return words[0] + " " + string(unicode.ToUpper(last)) + "."
}

// shortCounts is every short's counts: brought forward plus Maple's own records.
func (s *PostgresStore) shortCounts(ctx context.Context) (map[string]Counts, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT split_part(measure, ':', 1), split_part(measure, ':', 2), amount
		  FROM maple_brought_forward WHERE page = $1 AND period = 'all'
		UNION ALL SELECT 'views', short_id, views FROM short_views
		UNION ALL SELECT 'likes', short_id, count(*) FROM short_reactions WHERE value = 1 GROUP BY short_id
		UNION ALL SELECT 'comments', short_id, count(*) FROM short_comments GROUP BY short_id`, shortsForwardPage)
	if err != nil {
		return nil, fmt.Errorf("short counts: %w", err)
	}
	defer rows.Close()
	out := map[string]Counts{}
	for rows.Next() {
		var kind, id string
		var n int64
		if err := rows.Scan(&kind, &id, &n); err != nil {
			return nil, fmt.Errorf("short counts: %w", err)
		}
		c := out[id]
		switch kind {
		case "views":
			c.Views += n
		case "likes":
			c.Likes += n
		case "comments":
			c.Comments += n
		}
		out[id] = c
	}
	return out, rows.Err()
}

// listed is ErrNotFound unless Maple lists the short.
func (s *PostgresStore) listed(ctx context.Context, short string) error {
	stored, err := s.storedShorts(ctx)
	if err != nil {
		return err
	}
	for _, c := range stored.Clips {
		if c.ID == short {
			return nil
		}
	}
	return ErrNotFound
}

func (s *PostgresStore) View(ctx context.Context, short string) error {
	if err := s.listed(ctx, short); err != nil {
		return err
	}
	_, err := s.pool.Exec(ctx, `INSERT INTO short_views (short_id, views) VALUES ($1, 1)
		ON CONFLICT (short_id) DO UPDATE SET views = short_views.views + 1`, short)
	if err != nil {
		return fmt.Errorf("count a view: %w", err)
	}
	return nil
}

func (s *PostgresStore) React(ctx context.Context, user int64, short string, value int) (Reaction, error) {
	if err := s.listed(ctx, short); err != nil {
		return Reaction{}, err
	}
	var err error
	if value == 0 {
		_, err = s.pool.Exec(ctx, `DELETE FROM short_reactions WHERE short_id = $1 AND user_id = $2`, short, user)
	} else {
		_, err = s.pool.Exec(ctx, `INSERT INTO short_reactions (short_id, user_id, value) VALUES ($1, $2, $3)
			ON CONFLICT (short_id, user_id) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`, short, user, value)
	}
	if err != nil {
		return Reaction{}, fmt.Errorf("rate a short: %w", err)
	}
	counts, err := s.shortCounts(ctx)
	if err != nil {
		return Reaction{}, err
	}
	return Reaction{Likes: counts[short].Likes, Mine: value}, nil
}

func (s *PostgresStore) Reactions(ctx context.Context, user int64) (MyReactions, error) {
	rows, err := s.pool.Query(ctx, `SELECT short_id, value FROM short_reactions WHERE user_id = $1 ORDER BY short_id`, user)
	if err != nil {
		return MyReactions{}, fmt.Errorf("own ratings: %w", err)
	}
	defer rows.Close()
	out := MyReactions{Liked: []string{}, Disliked: []string{}}
	for rows.Next() {
		var id string
		var value int
		if err := rows.Scan(&id, &value); err != nil {
			return MyReactions{}, fmt.Errorf("own ratings: %w", err)
		}
		if value > 0 {
			out.Liked = append(out.Liked, id)
		} else {
			out.Disliked = append(out.Disliked, id)
		}
	}
	return out, rows.Err()
}

func (s *PostgresStore) Comments(ctx context.Context, short string) (ShortComments, error) {
	if err := s.listed(ctx, short); err != nil {
		return ShortComments{}, err
	}
	counts, err := s.shortCounts(ctx)
	if err != nil {
		return ShortComments{}, err
	}
	rows, err := s.pool.Query(ctx, `SELECT c.id, coalesce(u.full_name, ''), c.body, c.created_at
		FROM short_comments c JOIN accounts_user u ON u.id = c.user_id
		WHERE c.short_id = $1 ORDER BY c.created_at DESC, c.id DESC LIMIT $2`, short, commentsShown)
	if err != nil {
		return ShortComments{}, fmt.Errorf("comments: %w", err)
	}
	defer rows.Close()
	out := ShortComments{Count: counts[short].Comments, Comments: []ShortComment{}}
	for rows.Next() {
		var c ShortComment
		var full string
		if err := rows.Scan(&c.ID, &full, &c.Body, &c.At); err != nil {
			return ShortComments{}, fmt.Errorf("comments: %w", err)
		}
		c.Author = shortName(full)
		out.Comments = append(out.Comments, c)
	}
	return out, rows.Err()
}

func (s *PostgresStore) Comment(ctx context.Context, user int64, short, body string) (ShortComment, error) {
	if err := s.listed(ctx, short); err != nil {
		return ShortComment{}, err
	}
	c := ShortComment{Body: body}
	var full string
	err := s.pool.QueryRow(ctx, `WITH made AS (
			INSERT INTO short_comments (short_id, user_id, body) VALUES ($1, $2, $3) RETURNING id, created_at, user_id)
		SELECT made.id, made.created_at, coalesce(u.full_name, '') FROM made JOIN accounts_user u ON u.id = made.user_id`,
		short, user, body).Scan(&c.ID, &c.At, &full)
	if err != nil {
		return ShortComment{}, fmt.Errorf("comment: %w", err)
	}
	c.Author = shortName(full)
	return c, nil
}

// EngagementHandler serves the views, ratings and comments.
type EngagementHandler struct{ store Engagement }

func NewEngagementHandler(store Engagement) *EngagementHandler {
	return &EngagementHandler{store: store}
}

// Mount mounts watching and reading for everyone, and rating and commenting for people signed in.
func (h *EngagementHandler) Mount(r chi.Router, requireUser func(http.Handler) http.Handler) {
	r.With(httpx.RateLimit(viewLimit, time.Minute)).Post("/api/v1/site/shorts/{id}/views/", h.view)
	r.Get("/api/v1/site/shorts/{id}/comments/", h.comments)
	r.Group(func(r chi.Router) {
		r.Use(requireUser)
		r.Get("/api/v1/shorts/reactions/", h.reactions)
		r.With(identity.RateLimit(writeLimit, time.Minute)).Put("/api/v1/shorts/{id}/reaction/", h.react)
		r.With(identity.RateLimit(writeLimit, time.Minute)).Post("/api/v1/shorts/{id}/comments/", h.comment)
	})
}

func (h *EngagementHandler) view(w http.ResponseWriter, r *http.Request) {
	if err := h.store.View(r.Context(), chi.URLParam(r, "id")); err != nil {
		engagementError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *EngagementHandler) react(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Value *int `json:"value"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil || in.Value == nil || *in.Value < -1 || *in.Value > 1 {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "A rating is 1 (like), -1 (dislike) or 0 (none).")
		return
	}
	out, err := h.store.React(r.Context(), identity.UserFrom(r.Context()).ID, chi.URLParam(r, "id"), *in.Value)
	if err != nil {
		engagementError(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}

func (h *EngagementHandler) reactions(w http.ResponseWriter, r *http.Request) {
	out, err := h.store.Reactions(r.Context(), identity.UserFrom(r.Context()).ID)
	if err != nil {
		engagementError(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}

func (h *EngagementHandler) comments(w http.ResponseWriter, r *http.Request) {
	out, err := h.store.Comments(r.Context(), chi.URLParam(r, "id"))
	if err != nil {
		engagementError(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}

func (h *EngagementHandler) comment(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Body string `json:"body"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Write a comment first.")
		return
	}
	if reason := safety.Check(in.Body); reason != "" {
		httpx.WriteError(w, http.StatusBadRequest, "held_back", reason)
		return
	}
	out, err := h.store.Comment(r.Context(), identity.UserFrom(r.Context()).ID, chi.URLParam(r, "id"), strings.TrimSpace(in.Body))
	if err != nil {
		engagementError(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, out)
}

func engagementError(w http.ResponseWriter, err error) {
	if errors.Is(err, ErrNotFound) {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "We couldn't find that short.")
		return
	}
	slog.Error("site: shorts engagement", "err", err)
	httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Something went wrong. Please try again.")
}
