// Package netfeed is School Network's shared content (docs/school-network.md): the feeds, posts,
// teacher questions and learners' answers, reactions, comments, reports and moderation, and school
// follows. Who sees and posts what is decided here on the server, from the viewer's own classes,
// levels and schools (rules.go), never by the app.
package netfeed

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

const (
	prefix     = "/api/v1/network/"
	writeLimit = 60
	maxBody    = 4000
	maxTitle   = 160
	maxSubject = 60
	maxComment = 2000
	maxImages  = 9
	minReason  = 3
	maxReason  = 200
)

var (
	kinds          = []string{"post", "question", "project", "idea", "resource", "event", "vacancy"}
	scopes         = []string{"class", "school_level", "maple_level", "teachers", "public"}
	visibilities   = []string{"teacher_only", "after_answer", "open"}
	reactionKinds  = []string{"like", "helpful", "save", "join"}
	tabs           = []string{"all", "following", "schools", "teachers", "learners", "from-learners", "questions", "projects", "ideas", "resources", "events", "opportunities", "my-school", "mine"}
	errUnsupported = errors.New("unsupported")
)

type Handler struct {
	store       *PostgresStore
	links       Links
	requireUser func(http.Handler) http.Handler
}

func NewHandler(store *PostgresStore, links Links, requireUser func(http.Handler) http.Handler) *Handler {
	return &Handler{store: store, links: links, requireUser: requireUser}
}

func (h *Handler) Mount(r chi.Router) {
	r.Group(func(r chi.Router) {
		r.Use(h.requireUser)
		r.Get(prefix+"feed/", h.feed)
		r.Get(prefix+"learning/", h.learning)
		r.Get(prefix+"people/", h.people)
		r.With(identity.RateLimit(searchLimit, time.Minute)).Get(prefix+"search/", h.search)
		r.Get(prefix+"trending/", h.trending)
		r.Get(prefix+"posts/{id}/", h.one)
		r.Get(prefix+"posts/{id}/answers/", h.answers)
		r.Get(prefix+"posts/{id}/review/", h.review)
		r.Get(prefix+"posts/{id}/comments/", h.comments)
		r.Get(prefix+"moderation/", h.queue)
		r.Group(func(r chi.Router) {
			r.Use(identity.RateLimit(writeLimit, time.Minute))
			r.Post(prefix+"posts/", h.create)
			r.Post(prefix+"posts/{id}/answers/", h.answer)
			r.Post(prefix+"answers/{id}/feedback/", h.feedback)
			r.Put(prefix+"answers/{id}/helpful/", h.helpful)
			r.Put(prefix+"answers/{id}/draft/", h.draft)
			r.Patch(prefix+"posts/{id}/question/", h.editQuestion)
			r.Post(prefix+"posts/{id}/remind/", h.remind)
			r.Post(prefix+"posts/{id}/share/", h.share)
			r.Put(prefix+"posts/{id}/reactions/{kind}/", h.react(true))
			r.Delete(prefix+"posts/{id}/reactions/{kind}/", h.react(false))
			r.Post(prefix+"posts/{id}/comments/", h.comment)
			r.Post(prefix+"posts/{id}/report/", h.report)
			r.Post(prefix+"posts/{id}/moderate/", h.moderate)
			r.Put(prefix+"schools/{id}/follow/", h.follow(true))
			r.Delete(prefix+"schools/{id}/follow/", h.follow(false))
		})
	})
}

func (h *Handler) viewer(r *http.Request) (Viewer, error) {
	u := identity.UserFrom(r.Context())
	return h.store.Viewer(r.Context(), u.ID, u.Role)
}

func pathID(r *http.Request) (int64, bool) {
	id, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	return id, err == nil && id > 0
}

// target is the viewer and the path's id, or the error to answer with.
func (h *Handler) target(r *http.Request) (Viewer, int64, error) {
	id, ok := pathID(r)
	if !ok {
		return Viewer{}, 0, ErrNotFound
	}
	v, err := h.viewer(r)
	return v, id, err
}

// fail answers an error the way the app reads it.
func fail(w http.ResponseWriter, err error) {
	switch {
	case errors.Is(err, ErrNotFound):
		httpx.WriteError(w, http.StatusNotFound, "not_found", "That isn’t in your network.")
	case errors.Is(err, ErrForbidden):
		httpx.WriteError(w, http.StatusForbidden, "forbidden", "You can’t do that here. School Network keeps each level, class and school to its own people.")
	case errors.Is(err, ErrClosed):
		httpx.WriteError(w, http.StatusConflict, "closed", "This question has closed.")
	case errors.Is(err, ErrDuplicate):
		httpx.WriteError(w, http.StatusConflict, "duplicate", "You have already answered this question.")
	case errors.Is(err, ErrBadMedia):
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Attach only images and files you uploaded.")
	case errors.Is(err, errUnsupported):
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Choose one of the options shown.")
	default:
		slog.Error("netfeed", "err", err)
		httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Something went wrong. Please try again.")
	}
}

func (h *Handler) render(ctx context.Context, rows []dbgen.VisiblePostsRow) ([]PostJSON, error) {
	authors := make([]int64, 0, len(rows))
	for _, r := range rows {
		authors = append(authors, r.AuthorID)
	}
	photos, err := h.links.Links(ctx, authors)
	if err != nil {
		return nil, err
	}
	out := make([]PostJSON, 0, len(rows))
	for _, r := range rows {
		out = append(out, postJSON(r, h.links.File, photos))
	}
	return h.store.withExtras(ctx, out)
}

func page[T any](list []T) map[string]any {
	return map[string]any{"count": len(list), "next": nil, "previous": nil, "results": list}
}

func (h *Handler) feed(w http.ResponseWriter, r *http.Request) {
	tab := r.URL.Query().Get("tab")
	if tab == "" {
		tab = "all"
	}
	if !slices.Contains(tabs, tab) {
		fail(w, errUnsupported)
		return
	}
	v, err := h.viewer(r)
	if err != nil {
		fail(w, err)
		return
	}
	rows, err := h.store.Feed(r.Context(), v, tab)
	if err != nil {
		fail(w, err)
		return
	}
	posts, err := h.render(r.Context(), rows)
	if err != nil {
		fail(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, page(posts))
}

func (h *Handler) one(w http.ResponseWriter, r *http.Request) {
	v, id, err := h.target(r)
	if err != nil {
		fail(w, err)
		return
	}
	row, err := h.store.One(r.Context(), v, id)
	if err != nil {
		fail(w, err)
		return
	}
	posts, err := h.render(r.Context(), []dbgen.VisiblePostsRow{row})
	if err != nil {
		fail(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, posts[0])
}

type createJSON struct {
	Kind           string     `json:"kind"`
	Scope          string     `json:"scope"`
	Class          int64      `json:"class"`
	School         int64      `json:"school"`
	Level          int64      `json:"level"`
	AsSchool       int64      `json:"as_school"`
	Subject        string     `json:"subject"`
	Title          string     `json:"title"`
	Body           string     `json:"body"`
	AnswersVisible string     `json:"answers_visible"`
	DueAt          *time.Time `json:"due_at"`
	Images         []string   `json:"images"`
	Concept        *Concept   `json:"concept"`
	KeyConcepts    []string   `json:"key_concepts"`
	Resource       *struct {
		Media string `json:"media"`
		Name  string `json:"name"`
		Size  string `json:"size"`
		Kind  string `json:"kind"`
	} `json:"resource"`
}

func parseUUID(s string) (pgtype.UUID, bool) {
	var u pgtype.UUID
	return u, u.Scan(s) == nil && u.Valid
}

// input checks a new post's fields; the rules then decide whether the viewer may make it.
func (c createJSON) input() (Input, string) {
	body, title, subject := strings.TrimSpace(c.Body), strings.TrimSpace(c.Title), strings.TrimSpace(c.Subject)
	switch {
	case !slices.Contains(kinds, c.Kind) || !slices.Contains(scopes, c.Scope):
		return Input{}, "Choose what kind of post this is and who it is for."
	case body == "" || utf8.RuneCountInString(body) > maxBody:
		return Input{}, "Write the post (up to 4,000 characters)."
	case utf8.RuneCountInString(title) > maxTitle || utf8.RuneCountInString(subject) > maxSubject:
		return Input{}, "Keep the title under 160 characters and the subject under 60."
	case len(c.Images) > maxImages:
		return Input{}, "Attach up to 9 images."
	}
	visible := c.AnswersVisible
	if visible == "" {
		visible = "after_answer"
	}
	if !slices.Contains(visibilities, visible) {
		return Input{}, "Choose who sees the answers."
	}
	in := Input{
		Draft:   Draft{Kind: c.Kind, Scope: c.Scope, Class: c.Class, School: c.School, Level: c.Level, AsSchool: c.AsSchool},
		Subject: subject, Title: title, Body: body, AnswersVisible: visible, Due: c.DueAt,
	}
	for _, s := range c.Images {
		u, ok := parseUUID(s)
		if !ok {
			return Input{}, "Attach images you uploaded."
		}
		in.Images = append(in.Images, u)
	}
	concepts, ok := cleanConcepts(c.KeyConcepts)
	if !ok {
		return Input{}, keyConceptsProblem
	}
	in.KeyConcepts = concepts
	if c.Concept != nil {
		concept, problem := c.Concept.clean()
		if problem != "" {
			return Input{}, problem
		}
		in.Concept = concept
	}
	if res := c.Resource; res != nil {
		r := &ResourceInput{Name: strings.TrimSpace(res.Name), Size: strings.TrimSpace(res.Size), Kind: strings.TrimSpace(res.Kind)}
		if res.Media != "" {
			u, ok := parseUUID(res.Media)
			if !ok {
				return Input{}, "Attach a file you uploaded."
			}
			r.Media = u
		}
		if r.Name == "" {
			return Input{}, "Name the attached file."
		}
		in.Resource = r
	}
	return in, ""
}

func (h *Handler) create(w http.ResponseWriter, r *http.Request) {
	var body createJSON
	if err := httpx.DecodeJSON(r, &body); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Send the post as JSON.")
		return
	}
	in, problem := body.input()
	if problem != "" {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", problem)
		return
	}
	v, err := h.viewer(r)
	if err != nil {
		fail(w, err)
		return
	}
	id, status, err := h.store.Create(r.Context(), v, in)
	if err != nil {
		fail(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, map[string]any{"id": id, "status": status})
}

func (h *Handler) react(on bool) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		kind := chi.URLParam(r, "kind")
		if !slices.Contains(reactionKinds, kind) {
			fail(w, errUnsupported)
			return
		}
		v, id, err := h.target(r)
		if err == nil {
			err = h.store.React(r.Context(), v, id, kind, on)
		}
		if err != nil {
			fail(w, err)
			return
		}
		w.WriteHeader(http.StatusNoContent)
	}
}

func (h *Handler) follow(on bool) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		v, id, err := h.target(r)
		if err != nil {
			fail(w, err)
			return
		}
		if err := h.store.Follow(r.Context(), v, id, on); err != nil {
			fail(w, err)
			return
		}
		w.WriteHeader(http.StatusNoContent)
	}
}
