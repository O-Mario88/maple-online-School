package schoolpapers

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"strconv"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/learnerscope"
	"github.com/O-Mario88/maple-online-School/api/internal/library"
	"github.com/O-Mario88/maple-online-School/api/internal/media"
)

const (
	learnerRole = "student"
	pathLearner = "/api/v1/learner/school-papers/"
	pathTeacher = "/api/v1/teacher/past-papers/"
)

// Paper is an uploaded paper on the Past Papers page.
type Paper struct {
	ID          int64     `json:"id"`
	Kind        string    `json:"kind"`
	Exam        string    `json:"exam"`
	Board       string    `json:"board"`
	SubjectName string    `json:"subject_name"`
	Level       string    `json:"level"`
	Year        int       `json:"year"`
	Paper       string    `json:"paper"`
	Minutes     int       `json:"minutes"`
	Marks       int       `json:"marks"`
	School      string    `json:"school"`
	Teacher     string    `json:"teacher"`
	AddedAt     time.Time `json:"added_at"`
	// File is what kind of file it is: PDF, Word or Picture.
	File string `json:"file"`
	// Saved is whether the learner saved it.
	Saved bool `json:"saved"`
	// Item is the file in the teacher's library; only the teacher is sent it.
	Item string `json:"item,omitempty"`
}

type Handler struct {
	pool        *pgxpool.Pool
	links       *media.Signer
	requireUser func(http.Handler) http.Handler
}

// NewHandler takes the library's own signer, whose links its file route serves.
func NewHandler(pool *pgxpool.Pool, links *media.Signer, requireUser func(http.Handler) http.Handler) *Handler {
	return &Handler{pool: pool, links: links, requireUser: requireUser}
}

func (h *Handler) Mount(r chi.Router) {
	r.Group(func(r chi.Router) {
		r.Use(h.requireUser, learnerscope.Selected)
		r.Get(pathLearner, h.forLearner)
		r.Post(pathLearner+"{id}/open/", h.open)
		r.Put(pathLearner+"{id}/saved/", h.save)
		r.Delete(pathLearner+"{id}/saved/", h.unsave)
		r.Get(pathTeacher, h.ofTeacher)
		r.Delete(pathTeacher+"{id}/", h.withdraw)
	})
}

// papers reads the papers that match where, whose $1 is the person asking.
func (h *Handler) papers(ctx context.Context, person int64, where string) ([]Paper, error) {
	rows, err := h.pool.Query(ctx, `
		SELECT p.id, p.kind, p.exam, p.board, s.name, cl.name, p.year, p.paper, p.minutes, p.marks, i.name, COALESCE(u.full_name, ''),
		       p.added_at, c.mime_type, EXISTS (SELECT 1 FROM school_paper_saves v WHERE v.paper_id = p.id AND v.user_id = $1), p.item_id::text
		FROM school_papers p
		JOIN resources_contentitem c ON c.id = p.item_id
		JOIN curriculum_subject s ON s.id = p.subject_id
		JOIN curriculum_classlevel cl ON cl.id = p.class_level_id
		JOIN institutions_institution i ON i.id = p.school_id
		LEFT JOIN accounts_user u ON u.id = p.added_by
		WHERE `+where+`
		ORDER BY p.year DESC, p.exam, s.name, p.paper, p.id`, person)
	if err != nil {
		return nil, fmt.Errorf("read the uploaded papers: %w", err)
	}
	out, err := pgx.CollectRows(rows, pgx.RowToStructByPos[Paper])
	if err != nil {
		return nil, fmt.Errorf("read the uploaded papers: %w", err)
	}
	for i := range out {
		out[i].File = fileTypes[out[i].File]
	}
	return out, nil
}

// forLearner is the papers the learner's teachers uploaded; none while they are on their own study.
func (h *Handler) forLearner(w http.ResponseWriter, r *http.Request) {
	user, ok := learner(w, r)
	if !ok {
		return
	}
	out := []Paper{}
	if learnerscope.From(r.Context()) != learnerscope.Own {
		var err error
		if out, err = h.papers(r.Context(), user, `school_paper_reaches(p.id, $1)`); err != nil {
			failed(w, err)
			return
		}
	}
	for i := range out {
		out[i].Item = ""
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"results": out})
}

// ofTeacher is the papers the teacher has on the page.
func (h *Handler) ofTeacher(w http.ResponseWriter, r *http.Request) {
	out, err := h.papers(r.Context(), identity.UserFrom(r.Context()).ID, `p.added_by = $1 AND p.withdrawn_at IS NULL AND c.archived_at IS NULL`)
	if err != nil {
		failed(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"results": out})
}

// open gives the learner a signed link to the paper's file.
func (h *Handler) open(w http.ResponseWriter, r *http.Request) {
	user, ok := learner(w, r)
	if !ok {
		return
	}
	var item string
	err := h.pool.QueryRow(r.Context(), `SELECT item_id::text FROM school_papers WHERE id = $1 AND school_paper_reaches(id, $2)`, paperID(r), user).Scan(&item)
	if errors.Is(err, pgx.ErrNoRows) {
		notFound(w)
		return
	}
	if err != nil {
		failed(w, fmt.Errorf("open the paper: %w", err))
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]string{"url": library.SignedFileURL(h.links, item, time.Now())})
}

func (h *Handler) save(w http.ResponseWriter, r *http.Request) {
	user, ok := learner(w, r)
	if !ok {
		return
	}
	var reaches bool
	err := h.pool.QueryRow(r.Context(), `
		WITH theirs AS (SELECT id FROM school_papers WHERE id = $2 AND school_paper_reaches(id, $1)),
		     saved AS (INSERT INTO school_paper_saves (user_id, paper_id) SELECT $1, id FROM theirs ON CONFLICT DO NOTHING)
		SELECT EXISTS (SELECT 1 FROM theirs)`, user, paperID(r)).Scan(&reaches)
	switch {
	case err != nil:
		failed(w, fmt.Errorf("save the paper: %w", err))
	case !reaches:
		notFound(w)
	default:
		w.WriteHeader(http.StatusNoContent)
	}
}

func (h *Handler) unsave(w http.ResponseWriter, r *http.Request) {
	user, ok := learner(w, r)
	if !ok {
		return
	}
	if _, err := h.pool.Exec(r.Context(), `DELETE FROM school_paper_saves WHERE user_id = $1 AND paper_id = $2`, user, paperID(r)); err != nil {
		failed(w, fmt.Errorf("unsave the paper: %w", err))
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// withdraw takes the teacher's paper off the page; the file stays in their library.
func (h *Handler) withdraw(w http.ResponseWriter, r *http.Request) {
	tag, err := h.pool.Exec(r.Context(), `UPDATE school_papers SET withdrawn_at = now() WHERE id = $1 AND added_by = $2 AND withdrawn_at IS NULL`,
		paperID(r), identity.UserFrom(r.Context()).ID)
	switch {
	case err != nil:
		failed(w, fmt.Errorf("take the paper off: %w", err))
	case tag.RowsAffected() == 0:
		notFound(w)
	default:
		w.WriteHeader(http.StatusNoContent)
	}
}

// learner is the signed-in learner, having answered the request itself when the caller isn't one.
func learner(w http.ResponseWriter, r *http.Request) (int64, bool) {
	user := identity.UserFrom(r.Context())
	if user.Role != learnerRole {
		httpx.WriteError(w, http.StatusForbidden, "forbidden", "Past papers here are for learners.")
		return 0, false
	}
	return user.ID, true
}

// paperID is the paper the address names, or 0, which no paper has.
func paperID(r *http.Request) int64 {
	id, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	if err != nil {
		return 0
	}
	return id
}

func notFound(w http.ResponseWriter) {
	httpx.WriteError(w, http.StatusNotFound, "not_found", "That paper isn't here, or isn't yours to open.")
}

func failed(w http.ResponseWriter, err error) {
	if !errors.Is(err, context.Canceled) {
		slog.Error("school papers", "err", err)
	}
	httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Something went wrong. Please try again.")
}
