// Package cbepapers serves Kenya's past papers by system (docs/kenya-assessment-chain.md, A7; Edwin's specification
// of 16 Dec 2026). GET /api/v1/past-papers?system=CBE_26333 lists the papers of the national assessment the
// learner's class leads to (KPSEA, KJSEA or KCBE). GET /api/v1/past-papers/legacy-practice?strand_id= lists KCSE
// papers suggested for a strand of the learner's own class as optional revision: KCSE is the legacy 8-4-4
// examination, so it never becomes the learner's exam and its papers never count towards CBE grading.
package cbepapers

import (
	"errors"
	"log/slog"
	"net/http"
	"strconv"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

const cbeSystem = "CBE_26333"

const legacyNote = "KCSE is the legacy 8-4-4 examination. These papers are optional revision for this strand and never count towards KPSEA, KJSEA or KCBE."

// Paper is a past paper in a list; its page is /api/v1/site/past-papers/{board}/{subject}/{year}/.
type Paper struct {
	Board       string `json:"board"`
	Subject     string `json:"subject"`
	Year        int32  `json:"year"`
	Title       string `json:"title"`
	Exam        string `json:"exam"`
	SubjectName string `json:"subject_name"`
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
		r.Get("/api/v1/past-papers", h.cbe)
		r.Get("/api/v1/past-papers/legacy-practice", h.legacy)
	})
}

func (h *Handler) cbe(w http.ResponseWriter, r *http.Request) {
	if r.URL.Query().Get("system") != cbeSystem {
		httpx.WriteError(w, http.StatusBadRequest, "invalid",
			"Send ?system=CBE_26333. KCSE papers are in the legacy practice archive, /api/v1/past-papers/legacy-practice.")
		return
	}
	q := dbgen.New(h.pool)
	papers := []Paper{}
	exam, err := q.LearnerNationalExam(r.Context(), identity.UserFrom(r.Context()).ID)
	if errors.Is(err, pgx.ErrNoRows) {
		httpx.WriteJSON(w, http.StatusOK, map[string]any{"system": cbeSystem, "exam_code": "", "papers": papers})
		return
	}
	if err != nil {
		serverError(w, "learner exam", err)
		return
	}
	rows, err := q.CBEPapersForExam(r.Context(), exam)
	if err != nil {
		serverError(w, "CBE papers", err)
		return
	}
	for _, p := range rows {
		papers = append(papers, Paper{p.Board, p.Subject, p.Year, p.Title, p.Exam, p.SubjectName})
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"system": cbeSystem, "exam_code": exam, "papers": papers})
}

func (h *Handler) legacy(w http.ResponseWriter, r *http.Request) {
	strand, err := strconv.ParseInt(r.URL.Query().Get("strand_id"), 10, 64)
	if err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Send the strand as ?strand_id=, a number.")
		return
	}
	q := dbgen.New(h.pool)
	own, err := q.LearnerClassStrand(r.Context(), dbgen.LearnerClassStrandParams{TopicID: strand, AccountID: identity.UserFrom(r.Context()).ID})
	if err != nil {
		serverError(w, "learner strand", err)
		return
	}
	if !own {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "No such strand in your class.")
		return
	}
	rows, err := q.LegacyPapersForStrand(r.Context(), strand)
	if err != nil {
		serverError(w, "legacy papers", err)
		return
	}
	papers := make([]Paper, 0, len(rows))
	for _, p := range rows {
		papers = append(papers, Paper{p.Board, p.Subject, p.Year, p.Title, p.Exam, p.SubjectName})
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"practice_only": true, "note": legacyNote, "papers": papers})
}

func serverError(w http.ResponseWriter, action string, err error) {
	slog.Error(action, "err", err)
	httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Something went wrong. Please try again.")
}
