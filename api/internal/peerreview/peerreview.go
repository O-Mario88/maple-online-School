// Package peerreview lets learners who have handed work in read two classmates' work and say what is good in it and
// what to improve. Neither sees the other's name, nobody sees a mark, and the teacher can hold any review back.
package peerreview

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/assignmentwork"
	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/workrubric"
)

const (
	pathReview   = "/api/v1/learner/assignments/{ref}/peer-review/"
	pathDecision = "/api/v1/teacher/peer-reviews/{id}/decision/"

	learnerRole = "student"
	// each is how many classmates' work a learner reads.
	each = 2
	// A review says something, and doesn't run on.
	minWords = 10
	maxWords = 1000
)

// Why there is nothing to review now.
const (
	waitHandIn = "hand_in"  // the learner hasn't handed their own in
	waitDue    = "due"      // classmates can still hand in on time
	waitNobody = "nobody"   // no other typed work has come in, or none is left
	waitDone   = "finished" // they have given every review asked of them
)

// answers are what a learner can say about each criterion. None is a mark.
var answers = map[string]bool{"yes": true, "partly": true, "not_yet": true}

// Criterion is a line of the teacher's rubric, without its marks.
type Criterion struct {
	Key         string `json:"key"`
	Name        string `json:"name"`
	Description string `json:"description"`
}

// Work is a classmate's typed work. It carries no name and none of their files, which could show whose it is.
type Work struct {
	ReviewID     int64  `json:"review_id"`
	Solution     string `json:"solution"`
	FinalAnswer  string `json:"final_answer"`
	Code         string `json:"code"`
	CodeLanguage string `json:"code_language"`
}

// Page is where a learner is with reviewing. Wait is "" when there is a classmate's work to read: Work is the one they
// have opened, or null until they ask for it.
type Page struct {
	Title        string      `json:"title"`
	Instructions string      `json:"instructions"`
	OpensAt      *time.Time  `json:"opens_at"`
	Wait         string      `json:"wait"`
	Given        int         `json:"given"`
	Wanted       int         `json:"wanted"`
	Criteria     []Criterion `json:"criteria"`
	Work         *Work       `json:"work"`

	assessment int64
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
		r.Get(pathReview, h.get)
		r.Post(pathReview, h.next)
		r.Put(pathReview+"{id}/", h.give)
		r.Put(pathDecision, h.decide)
	})
}

type db interface {
	Query(ctx context.Context, sql string, args ...any) (pgx.Rows, error)
	QueryRow(ctx context.Context, sql string, args ...any) pgx.Row
	Exec(ctx context.Context, sql string, args ...any) (pgconn.CommandTag, error)
}

// others is classmates' work in assessment $1 that learner $2 could read: handed in, typed, and not theirs already.
const others = `FROM assessments_submission s JOIN accounts_user u ON u.id = s.student_id AND u.is_active
	WHERE s.assessment_id = $1 AND s.student_id <> $2 AND s.status IN ('submitted', 'graded')
	  AND btrim(concat(s.answers_data ->> 'solution', s.answers_data ->> 'final_answer', s.answers_data ->> 'code', s.answers_data ->> 'text')) <> ''
	  AND NOT EXISTS (SELECT 1 FROM peer_reviews p WHERE p.submission_id = s.id AND p.reviewer_id = $2)`

// page reads where the learner is. pgx.ErrNoRows when the work isn't theirs or has no reviewing.
func page(ctx context.Context, q db, learner int64, ref string) (Page, error) {
	brief, err := assignmentwork.Find(ctx, q, learner, ref)
	if err != nil {
		return Page{}, err
	}
	p := Page{Criteria: []Criterion{}}
	var handedIn, due bool
	var left int
	var open *int64
	var w Work
	var plain string
	err = q.QueryRow(ctx, `SELECT a.id, a.title, a.instructions, a.due_at, a.due_at <= now(),
		       EXISTS (SELECT 1 FROM assessments_submission m WHERE m.assessment_id = a.id AND m.student_id = $2 AND m.status IN ('submitted', 'graded')),
		       (SELECT count(*) FROM peer_reviews p JOIN assessments_submission s ON s.id = p.submission_id WHERE s.assessment_id = a.id AND p.reviewer_id = $2 AND p.given_at IS NOT NULL),
		       o.id, COALESCE(o.d ->> 'solution', ''), COALESCE(o.d ->> 'final_answer', ''), COALESCE(o.d ->> 'code', ''), COALESCE(o.d ->> 'code_language', ''), COALESCE(o.d ->> 'text', '')
		FROM learner_assignment_briefs b JOIN assessments_assessment a ON a.id = b.assessment_id
		LEFT JOIN LATERAL (SELECT p.id, s.answers_data AS d FROM peer_reviews p JOIN assessments_submission s ON s.id = p.submission_id
		                   WHERE s.assessment_id = a.id AND p.reviewer_id = $2 AND p.given_at IS NULL ORDER BY p.id LIMIT 1) o ON true
		WHERE b.id = $1 AND a.peer_review AND a.withdrawn_at IS NULL AND a.due_at IS NOT NULL`, brief, learner).
		Scan(&p.assessment, &p.Title, &p.Instructions, &p.OpensAt, &due, &handedIn, &p.Given, &open, &w.Solution, &w.FinalAnswer, &w.Code, &w.CodeLanguage, &plain)
	if err != nil {
		return Page{}, fmt.Errorf("where the reviewing is: %w", err)
	}
	if !handedIn || !due {
		p.Wanted, p.Wait = each, waitHandIn
		if handedIn {
			p.Wait = waitDue
		}
		// What the task is may still be shut to a learner who hasn't begun it.
		p.Instructions = ""
		return p, nil
	}
	if err := q.QueryRow(ctx, `SELECT count(*) `+others, p.assessment, learner).Scan(&left); err != nil {
		return Page{}, fmt.Errorf("count classmates' work: %w", err)
	}
	if open != nil {
		left++
	}
	p.Wanted = min(each, p.Given+left)
	switch {
	case open != nil:
		if w.Solution == "" && w.FinalAnswer == "" && w.Code == "" {
			w.Solution = plain
		}
		w.ReviewID, p.Work = *open, &w
	case p.Wanted == 0:
		p.Wait = waitNobody
	case p.Given >= p.Wanted:
		p.Wait = waitDone
	}
	lines, err := workrubric.Of(ctx, q, p.assessment)
	if err != nil {
		return Page{}, err
	}
	for _, l := range lines {
		p.Criteria = append(p.Criteria, Criterion{Key: l.Key, Name: l.Name, Description: l.Description})
	}
	return p, nil
}

func (h *Handler) get(w http.ResponseWriter, r *http.Request) {
	user, ok := learner(w, r)
	if !ok {
		return
	}
	p, err := page(r.Context(), h.pool, user.ID, chi.URLParam(r, "ref"))
	answer(w, p, err)
}

// next opens the classmate's work fewest have read. Asked again before that one is reviewed, it is the same one.
func (h *Handler) next(w http.ResponseWriter, r *http.Request) {
	user, ok := learner(w, r)
	if !ok {
		return
	}
	ctx, ref := r.Context(), chi.URLParam(r, "ref")
	var p Page
	err := pgx.BeginFunc(ctx, h.pool, func(tx pgx.Tx) error {
		var err error
		if p, err = page(ctx, tx, user.ID, ref); err != nil {
			return err
		}
		// One at a time for a piece of work, so the reading is shared out evenly.
		if _, err := tx.Exec(ctx, `SELECT 1 FROM assessments_assessment WHERE id = $1 FOR NO KEY UPDATE`, p.assessment); err != nil {
			return fmt.Errorf("take turns: %w", err)
		}
		if p, err = page(ctx, tx, user.ID, ref); err != nil || p.Wait != "" || p.Work != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `INSERT INTO peer_reviews (submission_id, reviewer_id) SELECT s.id, $2 `+others+`
			ORDER BY (SELECT count(*) FROM peer_reviews n WHERE n.submission_id = s.id), md5(s.id::text || $2::text) LIMIT 1`, p.assessment, user.ID); err != nil {
			return fmt.Errorf("open a classmate's work: %w", err)
		}
		p, err = page(ctx, tx, user.ID, ref)
		return err
	})
	answer(w, p, err)
}

type review struct {
	Strengths string            `json:"strengths"`
	Improve   string            `json:"improve"`
	Criteria  map[string]string `json:"criteria"`
}

// problem is what a review still lacks, in the learner's words; "" when it can be given.
func (in review) problem(criteria []Criterion) string {
	for _, c := range criteria {
		if !answers[in.Criteria[c.Key]] {
			return "Say whether the work does this: " + c.Name + "."
		}
	}
	if len(in.Criteria) != len(criteria) {
		return "This review doesn't fit the work. Please open it again."
	}
	for _, part := range []struct{ name, text string }{{"what works well", in.Strengths}, {"what to improve", in.Improve}} {
		switch n := utf8.RuneCountInString(part.text); {
		case n < minWords:
			return "Write a little more about " + part.name + "."
		case n > maxWords:
			return "Keep " + part.name + " to 1,000 characters."
		}
	}
	return ""
}

func (h *Handler) give(w http.ResponseWriter, r *http.Request) {
	user, ok := learner(w, r)
	if !ok {
		return
	}
	id, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	if err != nil {
		answer(w, nil, pgx.ErrNoRows)
		return
	}
	var in review
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "That review couldn't be read.")
		return
	}
	in.Strengths, in.Improve = strings.TrimSpace(in.Strengths), strings.TrimSpace(in.Improve)
	ctx, ref := r.Context(), chi.URLParam(r, "ref")
	p, err := page(ctx, h.pool, user.ID, ref)
	if err != nil {
		answer(w, nil, err)
		return
	}
	if p.Work == nil || p.Work.ReviewID != id {
		httpx.WriteError(w, http.StatusConflict, "given", "You have already sent this review.")
		return
	}
	if says := in.problem(p.Criteria); says != "" {
		httpx.WriteError(w, http.StatusBadRequest, "incomplete", says)
		return
	}
	criteria, err := json.Marshal(in.Criteria)
	if err != nil {
		answer(w, nil, err)
		return
	}
	if len(in.Criteria) == 0 {
		criteria = []byte("{}")
	}
	if _, err := h.pool.Exec(ctx, `UPDATE peer_reviews SET strengths = $3, improve = $4, criteria = $5, given_at = now()
		WHERE id = $1 AND reviewer_id = $2 AND given_at IS NULL`, id, user.ID, in.Strengths, in.Improve, criteria); err != nil {
		answer(w, nil, fmt.Errorf("keep the review: %w", err))
		return
	}
	p, err = page(ctx, h.pool, user.ID, ref)
	answer(w, p, err)
}

// decide shares a review with the classmate or holds it back. Only the teacher who set the work can.
func (h *Handler) decide(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	if err != nil {
		answer(w, nil, pgx.ErrNoRows)
		return
	}
	var in struct {
		Decision string `json:"decision"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil || in.Decision != Shared && in.Decision != Held {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Choose whether to share the review or hold it back.")
		return
	}
	tag, err := h.pool.Exec(r.Context(), `UPDATE peer_reviews p SET decision = $3, decided_by_id = $2, decided_at = now()
		FROM assessments_submission s JOIN assessments_assessment a ON a.id = s.assessment_id
		WHERE p.id = $1 AND s.id = p.submission_id AND a.created_by_id = $2 AND p.given_at IS NOT NULL`, id, identity.UserFrom(r.Context()).ID, in.Decision)
	if err == nil && tag.RowsAffected() == 0 {
		err = pgx.ErrNoRows
	}
	answer(w, map[string]string{"decision": in.Decision}, err)
}

func learner(w http.ResponseWriter, r *http.Request) (identity.User, bool) {
	user := identity.UserFrom(r.Context())
	if user.Role != learnerRole {
		httpx.WriteError(w, http.StatusForbidden, "forbidden", "Reviewing classmates' work is for learners.")
		return user, false
	}
	return user, true
}

func answer(w http.ResponseWriter, body any, err error) {
	switch {
	case errors.Is(err, pgx.ErrNoRows):
		httpx.WriteError(w, http.StatusNotFound, "not_found", "There is no review here for you.")
	case err != nil:
		slog.Error("peer review", "err", err)
		httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Could not complete that request.")
	default:
		httpx.WriteJSON(w, http.StatusOK, body)
	}
}
