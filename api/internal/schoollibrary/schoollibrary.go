// Package schoollibrary serves School admin › Library (docs/school-library.md, L1): a school's own library of
// textbooks, past papers, lesson plans, schemes of work, videos and question banks, kept by its leaders and librarian.
//
// A resource is a library item (resources_contentitem) owned by the school, with its file in library_files as the
// teacher Resource Library keeps files, and its kind, level and folder in school_library_items. It is private to the
// keepers until shared: with every teacher, a department (its folder in the teacher library), chosen teachers, or
// classes, whose learners and their parents then see it read-only in their library. Storage is the school's, counted
// and allowed as Subscription & Billing counts it.
package schoollibrary

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"strconv"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/media"
	"github.com/O-Mario88/maple-online-School/api/internal/roles"
)

const (
	basePath = "/api/v1/schools/{school}/library/"
	itemPath = basePath + "items/{id}/"
)

// keepers are the positions that keep a school's library: its leaders and its librarian.
var keepers = append(append([]string{}, roles.Leaders...), "librarian")

// Files is where uploads go and how links to them are signed (the library's own signer, so its file route serves
// them).
type Files struct {
	Blobs media.Blobs
	Links *media.Signer
}

type Handler struct {
	pool        *pgxpool.Pool
	files       Files
	requireUser func(http.Handler) http.Handler
	now         func() time.Time
}

func NewHandler(pool *pgxpool.Pool, files Files, requireUser func(http.Handler) http.Handler) *Handler {
	return &Handler{pool: pool, files: files, requireUser: requireUser, now: time.Now}
}

func (h *Handler) Mount(r chi.Router) {
	r.Group(func(r chi.Router) {
		r.Use(h.requireUser, noStore)
		r.Get(basePath, h.page)
		r.Post(basePath+"folders/", h.createFolder)
		r.Post(basePath+"items/", h.upload)
		r.Patch(itemPath, h.edit)
		r.Delete(itemPath, h.trash)
		r.Post(itemPath+"download/", h.download)
		r.Put(itemPath+"shares/", h.share)
		r.Get(basePath+"public/", h.public)
		r.Put(basePath+"public/{id}/recommendations/", h.recommend)
		r.Get(basePath+"network/", h.network)
		r.Post(basePath+"network/{id}/access/", h.access)
		r.Get(basePath+"requests/", h.requests)
		r.Post(basePath+"requests/{request}/messages/", h.reply)
	})
}

func noStore(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		next.ServeHTTP(w, r)
	})
}

// viewer is the signed-in keeper and the school whose library they are in.
type viewer struct{ id, school int64 }

// refusal is an answer worded for the person.
type refusal struct {
	status       int
	code, detail string
}

func (e refusal) Error() string { return e.detail }

func invalid(detail string) refusal {
	return refusal{status: http.StatusBadRequest, code: "invalid", detail: detail}
}

var (
	errNotKeeper = refusal{status: http.StatusForbidden, code: "permission_denied", detail: "Only the school's leaders and librarian keep its library."}
	errNotFound  = refusal{status: http.StatusNotFound, code: "not_found", detail: "That resource isn't in your school's library."}
)

// answer writes err as the refusal it is, or as a server error.
func answer(w http.ResponseWriter, action string, err error) {
	var r refusal
	if errors.As(err, &r) {
		httpx.WriteError(w, r.status, r.code, r.detail)
		return
	}
	slog.Error("school library", "action", action, "err", err)
	httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Something went wrong. Please try again.")
}

// keeper checks the person keeps the library of the school in the path.
func (h *Handler) keeper(ctx context.Context, r *http.Request) (viewer, error) {
	school, err := strconv.ParseInt(chi.URLParam(r, "school"), 10, 64)
	if err != nil || school <= 0 {
		return viewer{}, errNotKeeper
	}
	v := viewer{id: identity.UserFrom(ctx).ID, school: school}
	var ok bool
	if err := h.pool.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM institutions_institutionmembership
		WHERE user_id = $1 AND institution_id = $2 AND status = 'active' AND role = ANY($3))`, v.id, school, keepers).Scan(&ok); err != nil {
		return viewer{}, fmt.Errorf("the person's position: %w", err)
	}
	if !ok {
		return viewer{}, errNotKeeper
	}
	return v, nil
}

// itemID is the {id} in the path when it looks like a UUID, or "" (which nothing matches).
func itemID(r *http.Request) string {
	id := chi.URLParam(r, "id")
	if len(id) != 36 {
		return ""
	}
	return id
}

// held checks the resource is in the school's library and not in the trash.
func (h *Handler) held(ctx context.Context, v viewer, id string) error {
	if id == "" {
		return errNotFound
	}
	var ok bool
	if err := h.pool.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM school_library_items si JOIN resources_contentitem i ON i.id = si.item_id
		WHERE si.item_id = $1::uuid AND si.institution_id = $2 AND i.archived_at IS NULL)`, id, v.school).Scan(&ok); err != nil {
		return fmt.Errorf("find resource: %w", err)
	}
	if !ok {
		return errNotFound
	}
	return nil
}
