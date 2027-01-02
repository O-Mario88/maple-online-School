// Package learnerwork serves a learner's Assignments list: every published piece of work set for a class they
// are in, the activities and reading set for them, with its class level, subject and topic (as the teacher aligned it, else its class and topic) and where
// the learner stands on it (due, a draft kept on Maple,
// handed in or marked), and the drafts themselves.
package learnerwork

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"slices"
	"sort"
	"strconv"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/learnerscope"
)

const (
	pathWork  = "/api/v1/learner/work/"
	pathDraft = pathWork + "{id}/draft/"

	learnerRole = "student"
	// maxDraftBytes bounds one draft's answers.
	maxDraftBytes = 256 << 10
)

// Work is one piece of work set for the learner. State is due, draft, submitted or graded.
type Work struct {
	ID           int64      `json:"id"`
	Title        string     `json:"title"`
	Kind         string     `json:"kind"`
	Level        string     `json:"level"`
	Subject      string     `json:"subject"`
	Topic        *string    `json:"topic"`
	DueAt        *time.Time `json:"due_at"`
	MaxScore     float64    `json:"max_score"`
	State        string     `json:"state"`
	DraftSavedAt *time.Time `json:"draft_saved_at"`
	SubmittedAt  *time.Time `json:"submitted_at"`
	Score        *float64   `json:"score"`
	MarkedAt     *time.Time `json:"marked_at"`
	// StepsDone and StepsTotal count the learner's own checklist for the work; both are 0 until they open it.
	StepsDone  int `json:"steps_done"`
	StepsTotal int `json:"steps_total"`
	// Link is where work that isn't an assignment opens; "" for an assignment, which has its own page.
	Link string `json:"link"`
	// PaperID is the past paper the work is, sat in the exam simulator, and OpensAt when it opens; null for other work.
	PaperID *int64     `json:"paper_id"`
	OpensAt *time.Time `json:"opens_at"`
	// Closed is work past its time that takes nothing late, so the learner can't hand it in any more.
	Closed bool `json:"closed"`
	// School is whether a school set it; the list shows a learner their school work or their own study.
	School bool `json:"-"`
}

// Handler serves the list and the drafts.
type Handler struct {
	pool        *pgxpool.Pool
	requireUser func(http.Handler) http.Handler
}

func NewHandler(pool *pgxpool.Pool, requireUser func(http.Handler) http.Handler) *Handler {
	return &Handler{pool: pool, requireUser: requireUser}
}

func (h *Handler) Mount(r chi.Router) {
	r.Group(func(r chi.Router) {
		r.Use(h.requireUser, learnerscope.Selected)
		r.Get(pathWork, h.list)
		r.Get(pathDraft, h.getDraft)
		r.Put(pathDraft, h.saveDraft)
	})
}

// Visible is the rule for which work a learner sees, as the assessments API applies it: published work set for a class
// they are in or a class space they joined, and what they handed in wherever they are now. Withdrawn work stays with those who had handed it in.
const Visible = `learner_work_shown(a.id, ARRAY[$1::bigint]) AND a.id IN (SELECT w.assessment_id FROM learner_work(ARRAY[$1::bigint]) w)`

func learner(w http.ResponseWriter, r *http.Request) (identity.User, bool) {
	user := identity.UserFrom(r.Context())
	if user.Role != learnerRole {
		httpx.WriteError(w, http.StatusForbidden, "forbidden", "Assignments are for learners.")
		return user, false
	}
	return user, true
}

func (h *Handler) list(w http.ResponseWriter, r *http.Request) {
	user, ok := learner(w, r)
	if !ok {
		return
	}
	out, err := Everything(r.Context(), h.pool, user.ID)
	if err != nil {
		fail(w, "list the learner's work", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"results": within(out, learnerscope.From(r.Context()))})
}

// within keeps the work of the kind the request is for.
func within(work []Work, scope learnerscope.Scope) []Work {
	if scope == learnerscope.Both {
		return work
	}
	out := make([]Work, 0, len(work))
	for _, w := range work {
		if w.School == (scope == learnerscope.School) {
			out = append(out, w)
		}
	}
	return out
}

// Querier runs a query; a pool or a transaction.
type Querier interface {
	Query(ctx context.Context, sql string, args ...any) (pgx.Rows, error)
}

// ForLearner is every published piece of work set for a class the learner is in, open work first, then drafts,
// handed-in and marked work, each newest first. The parent home reads it for a linked child.
func ForLearner(ctx context.Context, db Querier, learnerID int64) ([]Work, error) {
	rows, err := db.Query(ctx, `
		SELECT a.id, a.title, a.type,
		       COALESCE(NULLIF(a.builder_config #>> '{curriculum,class_level_name}', ''), cls.level, ''),
		       COALESCE(NULLIF(a.builder_config #>> '{curriculum,subject_name}', ''), cls.subject, ''),
		       COALESCE(NULLIF(a.builder_config #>> '{curriculum,topic_name}', ''), tp.name), COALESCE(back.hand_in_by, a.due_at), a.max_score::float8,
		       COALESCE(d.saved_at, (SELECT x.created_at FROM practice_attempts x WHERE x.assessment_id = a.id AND x.user_id = $1 AND NOT x.completed AND NOT x.set_aside)), sub.status, sub.submitted_at, g.score::float8, g.graded_at,
		       COALESCE(steps.done, 0)::int, COALESCE(steps.total, 0)::int, a.practice_paper_id, a.opens_at,
		       EXISTS (SELECT 1 FROM assessment_classes t LEFT JOIN teacher_class_spaces s ON s.id = t.space_id
		                WHERE t.assessment_id = a.id AND COALESCE(t.class_id, s.class_id) IS NOT NULL),
		       COALESCE((a.practice_paper_id IS NOT NULL OR a.builder_config ->> 'allow_late' = 'false') AND COALESCE(back.hand_in_by, a.due_at) < now(), false)
		         OR COALESCE(a.time_limit_minutes IS NOT NULL AND back.id IS NULL AND sit.ends_at < now(), false)
		FROM assessments_assessment a
		LEFT JOIN curriculum_topic tp ON tp.id = a.topic_id
		LEFT JOIN LATERAL (
			SELECT l.name AS level, sj.name AS subject
			FROM assessment_classes t
			LEFT JOIN teacher_class_spaces s ON s.id = t.space_id
			JOIN classes_class c ON c.id = COALESCE(t.class_id, s.class_id)
			LEFT JOIN curriculum_classlevel l ON l.id = c.class_level_id
			LEFT JOIN institutions_institutionsubject isub ON isub.id = c.institution_subject_id
			LEFT JOIN curriculum_subject sj ON sj.id = isub.subject_id
			WHERE t.assessment_id = a.id
			ORDER BY EXISTS (SELECT 1 FROM classes_classenrollment e WHERE e.enrolled_class_id = c.id AND e.status = 'active' AND e.student_id = $1) DESC, t.id
			LIMIT 1) cls ON true
		LEFT JOIN work_sittings sit ON sit.assessment_id = a.id AND sit.student_id = $1
		LEFT JOIN learner_work_drafts d ON d.assessment_id = a.id AND d.student_id = $1
		LEFT JOIN LATERAL (SELECT id, status, submitted_at FROM assessments_submission
		                   WHERE assessment_id = a.id AND student_id = $1 ORDER BY id DESC LIMIT 1) sub ON true
		LEFT JOIN grading_graderecord g ON g.submission_id = sub.id
		LEFT JOIN work_returns back ON back.submission_id = sub.id AND back.came_back_at IS NULL
		LEFT JOIN LATERAL (
			SELECT count(*) FILTER (WHERE c.step ->> 'done' = 'true') AS done, count(*) AS total
			FROM (SELECT b.checklist_json FROM learner_assignment_briefs b
			      WHERE b.learner_user_id = $1 AND b.assessment_id = a.id ORDER BY b.updated_at DESC, b.id LIMIT 1) own,
			     jsonb_array_elements(own.checklist_json) AS c(step)) steps ON true
		WHERE `+Visible+`
		ORDER BY a.created_at DESC, a.id DESC`, learnerID)
	if err != nil {
		return nil, fmt.Errorf("list the learner's work: %w", err)
	}
	out, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (Work, error) {
		var wk Work
		var status *string
		err := row.Scan(&wk.ID, &wk.Title, &wk.Kind, &wk.Level, &wk.Subject, &wk.Topic, &wk.DueAt, &wk.MaxScore,
			&wk.DraftSavedAt, &status, &wk.SubmittedAt, &wk.Score, &wk.MarkedAt,
			&wk.StepsDone, &wk.StepsTotal, &wk.PaperID, &wk.OpensAt, &wk.School, &wk.Closed)
		wk.State = stateOf(status, wk.Score, wk.DraftSavedAt)
		wk.Closed = wk.Closed && stateRank[wk.State] == stateRank["due"]
		return wk, err
	})
	if err != nil {
		return nil, fmt.Errorf("read the learner's work: %w", err)
	}
	return inListOrder(out), nil
}

// A draft is still open, so it is listed among the work that is due.
var stateRank = map[string]int{"due": 0, "draft": 0, "submitted": 1, "graded": 2}

// inListOrder puts the work still open first, soonest due at the top and work with no due date after it, then work that
// closed before it was handed in, then handed-in and marked work with the latest first. Work that ties keeps the order it came in.
func inListOrder(work []Work) []Work {
	out := append(make([]Work, 0, len(work)), work...)
	sort.SliceStable(out, func(i, j int) bool {
		a, b := out[i], out[j]
		if stateRank[a.State] != stateRank[b.State] {
			return stateRank[a.State] < stateRank[b.State]
		}
		if a.Closed != b.Closed {
			return b.Closed
		}
		switch a.State {
		case "submitted":
			return later(a.SubmittedAt, b.SubmittedAt)
		case "graded":
			return later(a.MarkedAt, b.MarkedAt)
		}
		return a.DueAt != nil && (b.DueAt == nil || a.DueAt.Before(*b.DueAt))
	})
	return out
}

// later says whether a is after b; a time that isn't recorded comes last.
func later(a, b *time.Time) bool {
	return a != nil && (b == nil || a.After(*b))
}

// stateOf is where the learner stands: marked once a mark is recorded (or the work was marked on submission),
// handed in, a draft kept on Maple (as is work returned for changes), or due.
func stateOf(status *string, score *float64, draft *time.Time) string {
	switch {
	case score != nil || (status != nil && *status == "graded"):
		return "graded"
	case status != nil && *status == "returned":
		return "draft"
	case status != nil:
		return "submitted"
	case draft != nil:
		return "draft"
	default:
		return "due"
	}
}

// own is the learner's piece of work by the id in the path; it writes 404 when they can't see it.
func (h *Handler) own(w http.ResponseWriter, r *http.Request, learner int64) (int64, bool) {
	id, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	if err != nil || id <= 0 {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Not found.")
		return 0, false
	}
	var found bool
	if err := h.pool.QueryRow(r.Context(), `SELECT EXISTS (SELECT 1 FROM assessments_assessment a WHERE a.id = $2 AND `+Visible+`)`, learner, id).Scan(&found); err != nil {
		fail(w, "find the learner's work", err)
		return 0, false
	}
	if !found {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Not found.")
		return 0, false
	}
	return id, true
}

type draft struct {
	AnswersData json.RawMessage `json:"answers_data"`
	SavedAt     *time.Time      `json:"saved_at"`
}

func (h *Handler) getDraft(w http.ResponseWriter, r *http.Request) {
	user, ok := learner(w, r)
	if !ok {
		return
	}
	id, ok := h.own(w, r, user.ID)
	if !ok {
		return
	}
	out := draft{AnswersData: json.RawMessage(`{}`)}
	err := h.pool.QueryRow(r.Context(), `SELECT answers_data, saved_at FROM learner_work_drafts WHERE assessment_id = $1 AND student_id = $2`,
		id, user.ID).Scan(&out.AnswersData, &out.SavedAt)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		fail(w, "read the draft", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}

func (h *Handler) saveDraft(w http.ResponseWriter, r *http.Request) {
	user, ok := learner(w, r)
	if !ok {
		return
	}
	id, ok := h.own(w, r, user.ID)
	if !ok {
		return
	}
	r.Body = http.MaxBytesReader(w, r.Body, maxDraftBytes)
	var in struct {
		AnswersData map[string]json.RawMessage `json:"answers_data"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "The draft must be your answers.")
		return
	}
	// A draft becomes the hand-in, so it keeps nothing only the server may say about the work.
	body, err := json.Marshal(LearnerAnswers(in.AnswersData))
	if err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "The draft must be your answers.")
		return
	}
	var saved time.Time
	err = h.pool.QueryRow(r.Context(), `
		INSERT INTO learner_work_drafts (assessment_id, student_id, answers_data, saved_at)
		SELECT $1, $2, $3, now()
		WHERE NOT EXISTS (SELECT 1 FROM assessments_submission WHERE assessment_id = $1 AND student_id = $2 AND status <> 'returned')
		  AND NOT EXISTS (SELECT 1 FROM assessments_assessment WHERE id = $1 AND practice_paper_id IS NOT NULL)
		ON CONFLICT (assessment_id, student_id) DO UPDATE SET answers_data = EXCLUDED.answers_data, saved_at = EXCLUDED.saved_at
		RETURNING saved_at`, id, user.ID, body).Scan(&saved)
	if errors.Is(err, pgx.ErrNoRows) {
		httpx.WriteError(w, http.StatusConflict, "already_submitted", "You have already handed this in, or it is a past paper you sit on its own page.")
		return
	}
	if err != nil {
		fail(w, "save the draft", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, draft{AnswersData: body, SavedAt: &saved})
}

func fail(w http.ResponseWriter, what string, err error) {
	slog.Error(what, "err", err)
	httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Something went wrong. Please try again.")
}

// serverAnswerKeys are fields of a submission's answers that only the server may write: a learner who sends one is
// saying something about their own work that is not theirs to say.
var serverAnswerKeys = []string{"ai_suggested_score", "avatar_key"}

// LearnerAnswers is what a learner sent as their answers, without any field only the server may write. Every route
// that stores answers or a draft a learner sent as they stand passes them through here.
func LearnerAnswers(sent map[string]json.RawMessage) map[string]json.RawMessage {
	kept := make(map[string]json.RawMessage, len(sent))
	for key, value := range sent {
		if !slices.Contains(serverAnswerKeys, key) {
			kept[key] = value
		}
	}
	return kept
}
