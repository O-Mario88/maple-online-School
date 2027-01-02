// Package teacherlibrary serves Teach › Library, a teacher's Resource Library: their files in folders
// (their own, their school department's and their classes'), what colleagues shared with them,
// co-teaching collections, favourites, popular downloads, storage use and the trash.
//
// Its files are library items (resources_contentitem) with a file in library_files, so a teacher's
// PDFs are the same records the curriculum library shows; Word, slide, spreadsheet, picture and video
// files stay here, because only PDFs open in the library's reader.
package teacherlibrary

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"slices"
	"strconv"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/media"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/roles"
	"github.com/O-Mario88/maple-online-School/api/internal/teacherscope"
)

const (
	pathLibrary     = "/api/v1/teacher/library/"
	pathFolders     = pathLibrary + "folders/"
	pathCollections = pathLibrary + "collections/"
	pathColleagues  = pathLibrary + "colleagues/"
	pathFiles       = pathLibrary + "files/"
	pathFile        = pathFiles + "{id}/"

	// storageQuota is what every teacher may keep: 10 GB.
	storageQuota int64 = 10_000_000_000
)

var errNotFound = errors.New("not found")

// Files is where uploads go and how links to them are signed (the library's own signer, so its
// file route serves them).
type Files struct {
	Blobs media.Blobs
	Links *media.Signer
}

type Handler struct {
	pool        *pgxpool.Pool
	files       Files
	photos      *media.PhotoLinks
	requireUser func(http.Handler) http.Handler
}

func NewHandler(pool *pgxpool.Pool, files Files, photos *media.PhotoLinks, requireUser func(http.Handler) http.Handler) *Handler {
	return &Handler{pool: pool, files: files, photos: photos, requireUser: requireUser}
}

func (h *Handler) Mount(open chi.Router) {
	open.Group(func(r chi.Router) {
		r.Use(h.requireUser)
		h.mountFronts(open, r)
		r.Get(pathLibrary, h.page)
		r.Post(pathFolders, h.createFolder)
		r.Post(pathCollections, h.createCollection)
		r.Get(pathColleagues, h.colleagues)
		r.Post(pathFiles, h.upload)
		r.Delete(pathFile, h.trash)
		r.Post(pathFile+"restore/", h.restore)
		r.Post(pathFile+"open/", h.open)
		r.Post(pathFile+"download/", h.download)
		r.Put(pathFile+"favorite/", h.favorite)
		r.Delete(pathFile+"favorite/", h.unfavorite)
		r.Put(pathFile+"shares/", h.share)
		r.Post(pathFile+"versions/", h.addVersion)
		r.Post(pathFile+"versions/{version}/open/", h.openVersion)
	})
}

// viewer is the signed-in teacher and the schools they work at.
type viewer struct {
	id      int64
	schools []int64
	// folders are the folders they can see: their own, their schools' departments', those shared with
	// them, and every folder inside one of those.
	folders []int64
}

func (v viewer) staffAt(school int64) bool { return slices.Contains(v.schools, school) }

// teacher loads the viewer, writing 403 for anyone who doesn't teach.
func (h *Handler) teacher(w http.ResponseWriter, r *http.Request) (viewer, bool) {
	ctx := r.Context()
	user := identity.UserFrom(ctx)
	v := viewer{id: user.ID}
	var err error
	if v.schools, err = h.ids(ctx, `SELECT DISTINCT institution_id FROM institutions_institutionmembership
		WHERE user_id = $1 AND status = 'active' AND role = ANY($2::text[])`, user.ID, roles.Staff); err != nil {
		failed(w, "load teacher", err)
		return viewer{}, false
	}
	if user.Role != "teacher" && len(v.schools) == 0 {
		httpx.WriteError(w, http.StatusForbidden, "forbidden", "Only teachers keep a Resource Library.")
		return viewer{}, false
	}
	// In one workspace only that school's shelves are open (none in the personal one); the teacher's
	// own files and what colleagues shared with them stay theirs everywhere.
	ws, ok := teacherscope.ResolveOrWrite(ctx, dbgen.New(h.pool), w, r, user)
	if !ok {
		return viewer{}, false
	}
	switch {
	case ws.Filter == teacherscope.Personal:
		v.schools = []int64{}
	case ws.School() != 0:
		v.schools = []int64{ws.School()}
	}
	if v.folders, err = h.ids(ctx, `WITH RECURSIVE seen(id) AS (
			SELECT f.id FROM teacher_library_folders f
			WHERE (f.owner_id = $1
			       -- in one workspace, a department folder the teacher made opens only in its own school
			       AND (NOT $3::boolean OR f.section <> 'department' OR f.institution_id = ANY($2::bigint[])))
			   OR (f.section = 'department' AND f.institution_id = ANY($2::bigint[]))
			   OR EXISTS (SELECT 1 FROM teacher_library_folder_shares s WHERE s.folder_id = f.id AND s.user_id = $1)
			UNION
			SELECT c.id FROM teacher_library_folders c JOIN seen ON c.parent_id = seen.id)
		SELECT id FROM seen`, v.id, v.schools, ws.Filter != teacherscope.All); err != nil {
		failed(w, "load folders", err)
		return viewer{}, false
	}
	return v, true
}

// ids runs a query that returns one id per row.
func (h *Handler) ids(ctx context.Context, query string, args ...any) ([]int64, error) {
	rows, err := h.pool.Query(ctx, query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []int64{}
	for rows.Next() {
		var id int64
		if err := rows.Scan(&id); err != nil {
			return nil, err
		}
		out = append(out, id)
	}
	return out, rows.Err()
}

// notSchoolItem is the SQL test that item i isn't a School admin › Library resource: those are the school's, kept on
// its library page, even when the person who uploaded them also keeps a Resource Library.
const notSchoolItem = `NOT EXISTS (SELECT 1 FROM school_library_items si WHERE si.item_id = i.id)`

// sharedBySchool is the SQL test that item i is a School admin › Library resource its school shared with all its
// teachers, at one of the schools in $2.
const sharedBySchool = `SELECT 1 FROM school_library_shares ss JOIN school_library_items si ON si.item_id = ss.item_id
	WHERE ss.item_id = i.id AND ss.audience = 'all_teachers' AND si.institution_id = ANY($2::bigint[])`

// visibleItem is the SQL test that item i is a Resource Library file the viewer may open: $1 is the
// viewer, $2 their schools and $3 the folders they can see.
const visibleItem = `EXISTS (SELECT 1 FROM library_files lf0 WHERE lf0.item_id = i.id) AND (
	i.uploaded_by_id = $1
	OR EXISTS (SELECT 1 FROM teacher_library_item_shares s WHERE s.item_id = i.id AND s.user_id = $1)
	OR EXISTS (` + sharedBySchool + `)
	OR EXISTS (SELECT 1 FROM teacher_library_folder_items fi JOIN teacher_library_folders f ON f.id = fi.folder_id
	           WHERE fi.item_id = i.id AND (fi.folder_id = ANY($3::bigint[])
	                 OR (f.section = 'department' AND f.institution_id = ANY($2::bigint[]))))
	OR EXISTS (SELECT 1 FROM teacher_library_collection_items ci JOIN teacher_library_collection_members m
	           ON m.collection_id = ci.collection_id WHERE ci.item_id = i.id AND m.user_id = $1))`

// canSee reports whether the viewer may open a file that isn't in the trash.
func (h *Handler) canSee(ctx context.Context, v viewer, item string) (bool, error) {
	var ok bool
	err := h.pool.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM resources_contentitem i
		WHERE i.id = $4::uuid AND i.archived_at IS NULL AND `+visibleItem+`)`, v.id, v.schools, v.folders, item).Scan(&ok)
	if err != nil {
		return false, fmt.Errorf("can see file: %w", err)
	}
	return ok, nil
}

// fileID is the {id} in the path when it is a UUID, or "" (which nothing matches).
func fileID(r *http.Request) string {
	id := chi.URLParam(r, "id")
	if len(id) != 36 {
		return ""
	}
	return id
}

func int64Param(raw string) (int64, bool) {
	if raw == "" {
		return 0, false
	}
	n, err := strconv.ParseInt(raw, 10, 64)
	return n, err == nil && n > 0
}

func failed(w http.ResponseWriter, what string, err error) {
	slog.Error("teacher library", "what", what, "err", err)
	httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Could not complete that request.")
}

func notFound(w http.ResponseWriter) {
	httpx.WriteError(w, http.StatusNotFound, "not_found", "Not found.")
}

func badRequest(w http.ResponseWriter, msg string) {
	httpx.WriteError(w, http.StatusBadRequest, "invalid", msg)
}
