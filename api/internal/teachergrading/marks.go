package teachergrading

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/markassist"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/setpapers"
	"github.com/O-Mario88/maple-online-School/api/internal/studyrecs"
	"github.com/O-Mario88/maple-online-School/api/internal/teacherscope"
	"github.com/O-Mario88/maple-online-School/api/internal/worknotes"
	"github.com/O-Mario88/maple-online-School/api/internal/workrubric"
)

// A mark is a draft while the teacher works on it, final once they say it is ready, and the learner's once it is
// released. Drafts live in mark_drafts, the released mark in grading_graderecord and the marks it replaced in
// mark_history, so nothing that reads a learner's marks can meet one that was not released.

const (
	maxFeedback = 5000
	maxReason   = 500
	// unsetMarks is what work with no marks of its own is marked out of.
	unsetMarks = 100
)

// outcomeLevels are the levels a teacher sets on a learning outcome, as on an Activity of Integration.
var outcomeLevels = []string{"further_practice", "developing", "demonstrating"}

var errOldPage = errors.New("the mark changed since the page was opened")

// markIn is a mark as the page sends it.
type markIn struct {
	Score         int            `json:"score"`
	Feedback      string         `json:"feedback"`
	RubricScores  map[string]int `json:"rubric_scores"`
	QuickComments []string       `json:"quick_comments"`
	// Levels are what the teacher sets on criteria that assess a learning outcome. A score never sets one.
	Levels map[string]string `json:"levels"`
	// Version is the mark the page was showing, 0 for none; a page that sends it can't replace a mark it never saw.
	Version *int   `json:"version"`
	Reason  string `json:"reason"` // why a mark already given changes
	// Suggestion says which marking suggestion the teacher had before them and whether they set it aside; null for none.
	Suggestion *markassist.Use `json:"suggestion"`
}

// draftIn is a mark still being worked on. Ready says the teacher has finished with it.
type draftIn struct {
	Score         *int              `json:"score"`
	Feedback      string            `json:"feedback"`
	RubricScores  map[string]int    `json:"rubric_scores"`
	QuickComments []string          `json:"quick_comments"`
	Levels        map[string]string `json:"levels"`
	Reason        string            `json:"reason"`
	Ready         bool              `json:"ready"`
}

// Draft is a teacher's unreleased mark.
type Draft struct {
	Score         *int              `json:"score"`
	Feedback      string            `json:"feedback"`
	RubricScores  map[string]int    `json:"rubric_scores"`
	QuickComments []string          `json:"quick_comments"`
	Levels        map[string]string `json:"levels"`
	Reason        string            `json:"reason"`
	Ready         bool              `json:"ready"`
	SavedAt       time.Time         `json:"saved_at"`
}

// Mark is one mark a hand-in was given. ReplacedAt is null on the one that counts.
type Mark struct {
	Version      int               `json:"version"`
	Score        float64           `json:"score"`
	Feedback     string            `json:"feedback"`
	RubricScores map[string]int    `json:"rubric_scores"`
	Levels       map[string]string `json:"levels"`
	Reason       string            `json:"reason"`
	MarkedBy     string            `json:"marked_by"`
	MarkedAt     time.Time         `json:"marked_at"`
	ReplacedAt   *time.Time        `json:"replaced_at"`
}

// handIn is the submission being marked, which the teacher may mark.
type handIn struct {
	id, assessment int64
	maxScore       int
	paper          bool
}

func wholeMarks(marks float64) int {
	if whole := int(math.Round(marks)); whole > 0 {
		return whole
	}
	return unsetMarks
}

func refuse(w http.ResponseWriter, detail string) {
	httpx.WriteError(w, http.StatusBadRequest, "invalid", detail)
}

func notFound(w http.ResponseWriter, what string) {
	httpx.WriteError(w, http.StatusNotFound, "not_found", what+" not found.")
}

// opened is the teacher and the hand-in in the address, once they may mark it. It writes the refusal itself.
func (h *Handler) opened(w http.ResponseWriter, r *http.Request) (identity.User, handIn, bool) {
	ctx := r.Context()
	user, ok := h.authorizeTeacher(ctx, w, r)
	if !ok {
		return user, handIn{}, false
	}
	id, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	if err != nil || id <= 0 {
		refuse(w, "Invalid submission id.")
		return user, handIn{}, false
	}
	q := dbgen.New(h.pool)
	ws, ok := teacherscope.ResolveOrWrite(ctx, q, w, r, user)
	if !ok {
		return user, handIn{}, false
	}
	sub, err := q.GetSubmissionForTeacherGrading(ctx, dbgen.GetSubmissionForTeacherGradingParams{
		ID: id, CreatedByID: pgtype.Int8{Int64: user.ID, Valid: true}, WorkspaceSchool: ws.Filter,
	})
	if errors.Is(err, pgx.ErrNoRows) {
		notFound(w, "Submission")
		return user, handIn{}, false
	}
	if err != nil {
		failed(w, err)
		return user, handIn{}, false
	}
	paper, err := setpapers.IsPaper(ctx, h.pool, sub.AssessmentID)
	if err != nil {
		failed(w, err)
		return user, handIn{}, false
	}
	return user, handIn{id: id, assessment: sub.AssessmentID, maxScore: wholeMarks(sub.MaxScore), paper: paper}, true
}

// openedWork is opened for work that is marked as a whole, which a past paper is not.
func (h *Handler) openedWork(w http.ResponseWriter, r *http.Request) (identity.User, handIn, bool) {
	user, sub, ok := h.opened(w, r)
	if ok && sub.paper {
		httpx.WriteError(w, http.StatusConflict, "paper", "This is a past paper. Mark its answers one by one, then send the result.")
		return user, sub, false
	}
	return user, sub, ok
}

// tidy trims a mark and says what is wrong with it, "" when nothing is.
func (m *markIn) tidy(maxScore int) string {
	m.Feedback, m.Reason = strings.TrimSpace(m.Feedback), strings.TrimSpace(m.Reason)
	if m.RubricScores == nil {
		m.RubricScores = map[string]int{}
	}
	if m.QuickComments == nil {
		m.QuickComments = []string{}
	}
	switch {
	case m.Score < 0 || m.Score > maxScore:
		return fmt.Sprintf("Score must be between 0 and %d.", maxScore)
	case utf8.RuneCountInString(m.Feedback) > maxFeedback:
		return "Feedback can be up to 5,000 characters."
	case utf8.RuneCountInString(m.Reason) > maxReason:
		return "Say why the mark changes in up to 500 characters."
	}
	return ""
}

// kept is the marks and levels by criterion and the quick comments as the database keeps them.
func (m *markIn) kept() (rubric, quick, levels []byte, err error) {
	if rubric, err = json.Marshal(m.RubricScores); err != nil {
		return nil, nil, nil, fmt.Errorf("write the rubric's marks: %w", err)
	}
	if quick, err = json.Marshal(m.QuickComments); err != nil {
		return nil, nil, nil, fmt.Errorf("write the quick comments: %w", err)
	}
	if levels, err = json.Marshal(m.Levels); err != nil {
		return nil, nil, nil, fmt.Errorf("write the levels: %w", err)
	}
	return rubric, quick, levels, nil
}

func (h *Handler) saveGrade(w http.ResponseWriter, r *http.Request) {
	user, sub, ok := h.openedWork(w, r)
	if !ok {
		return
	}
	var in markIn
	if err := httpx.DecodeJSON(r, &in); err != nil {
		refuse(w, "Invalid grade payload.")
		return
	}
	if problem := in.tidy(sub.maxScore); problem != "" {
		refuse(w, problem)
		return
	}
	if !h.keepsLevels(w, r, sub, &in) || !h.allowsRubric(w, r, sub, in) {
		return
	}
	var saved SavedGradeResponse
	err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		var err error
		saved, err = give(r.Context(), tx, user.ID, sub, in)
		return err
	})
	if errors.Is(err, errReturnedAlready) {
		httpx.WriteError(w, http.StatusConflict, "returned", "This work is back with the learner. Mark it once they hand it in again.")
		return
	}
	if errors.Is(err, errOldPage) {
		httpx.WriteError(w, http.StatusConflict, "changed", "This work was marked again since you opened it. Reload the page to see the newer mark.")
		return
	}
	if errors.Is(err, errNeedReason) {
		httpx.WriteError(w, http.StatusBadRequest, "reason", "Say why the mark changes. The learner has the one you sent.")
		return
	}
	if err != nil {
		failed(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, saved)
}

func (h *Handler) allowsRubric(w http.ResponseWriter, r *http.Request, sub handIn, in markIn) bool {
	if !h.allowsLevels(w, r, sub, in.Levels) {
		return false
	}
	if len(in.RubricScores) == 0 {
		return true
	}
	fits, err := h.fitsRubric(r.Context(), sub.assessment, sub.id, in.RubricScores, in.Score)
	if err != nil {
		failed(w, err)
		return false
	}
	if !fits {
		httpx.WriteError(w, http.StatusBadRequest, "rubric", "These marks do not fit the assignment’s rubric. Reload the page and mark it again.")
	}
	return fits
}

// keepsLevels gives a mark that says nothing of levels the ones the teacher already set; an empty list takes them away.
func (h *Handler) keepsLevels(w http.ResponseWriter, r *http.Request, sub handIn, in *markIn) bool {
	if in.Levels != nil {
		return true
	}
	in.Levels = map[string]string{}
	err := h.pool.QueryRow(r.Context(), `SELECT rubric_levels FROM grading_graderecord WHERE submission_id = $1`, sub.id).Scan(&in.Levels)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		failed(w, fmt.Errorf("read the levels already set: %w", err))
		return false
	}
	return true
}

// allowsLevels refuses a level on a criterion that assesses no learning outcome, or one Maple doesn't have.
func (h *Handler) allowsLevels(w http.ResponseWriter, r *http.Request, sub handIn, levels map[string]string) bool {
	if len(levels) == 0 {
		return true
	}
	lines, err := workrubric.Of(r.Context(), h.pool, sub.assessment)
	if err != nil {
		failed(w, err)
		return false
	}
	outcomes := outcomesOf(lines)
	for key, level := range levels {
		if _, ok := outcomes[key]; !ok || !slices.Contains(outcomeLevels, level) {
			refuse(w, "Set a level only on a criterion that assesses a learning outcome.")
			return false
		}
	}
	return true
}

// outcomesOf is the learning outcome each criterion assesses, for those that assess one.
func outcomesOf(lines []workrubric.Line) map[string]int64 {
	out := map[string]int64{}
	for _, l := range lines {
		if l.Outcome != nil {
			out[l.Key] = *l.Outcome
		}
	}
	return out
}

// recordLevels makes the levels of a released mark the learner's evidence on their outcomes, in place of the evidence
// of the mark it corrects, which stays on record. A correction's evidence stands at the time of what it replaces.
func recordLevels(ctx context.Context, tx pgx.Tx, teacher int64, sub handIn, levels map[string]string) error {
	q := dbgen.New(tx)
	first, err := q.SupersedeEvidence(ctx, dbgen.SupersedeEvidenceParams{SourceKind: worknotes.AssignmentEvidence, SourceID: sub.id})
	if err != nil {
		return fmt.Errorf("replace the evidence: %w", err)
	}
	if len(levels) == 0 {
		return studyrecs.SettleWork(ctx, tx, worknotes.AssignmentEvidence, sub.id)
	}
	lines, err := workrubric.Of(ctx, tx, sub.assessment)
	if err != nil {
		return err
	}
	var learner int64
	if err := tx.QueryRow(ctx, `SELECT student_id FROM assessments_submission WHERE id = $1`, sub.id).Scan(&learner); err != nil {
		return fmt.Errorf("read whose work it is: %w", err)
	}
	outcomes := outcomesOf(lines)
	for _, l := range lines {
		level, ok := levels[l.Key]
		if !ok {
			continue
		}
		if err := q.AddCompetencyEvidence(ctx, dbgen.AddCompetencyEvidenceParams{LearnerID: learner, CompetencyID: outcomes[l.Key], Level: level,
			SourceKind: worknotes.AssignmentEvidence, SourceID: sub.id, VerifiedBy: pgtype.Int8{Int64: teacher, Valid: true}, RecordedAt: first}); err != nil {
			return fmt.Errorf("record a level: %w", err)
		}
	}
	return studyrecs.SettleWork(ctx, tx, worknotes.AssignmentEvidence, sub.id)
}

// give releases a mark: it becomes the one that counts, the mark it replaces is kept, and the learner and their
// parents are told once. The same mark given again changes nothing.
func give(ctx context.Context, tx pgx.Tx, teacher int64, sub handIn, in markIn) (SavedGradeResponse, error) {
	q := dbgen.New(tx)
	out := SavedGradeResponse{SubmissionID: sub.id, Score: in.Score, Feedback: in.Feedback, RubricScores: in.RubricScores, QuickComments: in.QuickComments, Levels: in.Levels}
	rubric, quick, levels, err := in.kept()
	if err != nil {
		return out, err
	}
	if err := q.LockSubmission(ctx, sub.id); err != nil {
		return out, fmt.Errorf("hold the submission: %w", err)
	}
	var status string
	if err := tx.QueryRow(ctx, `SELECT status FROM assessments_submission WHERE id = $1`, sub.id).Scan(&status); err != nil {
		return out, fmt.Errorf("read where the work stands: %w", err)
	}
	if status == statusReturned {
		return out, errReturnedAlready
	}
	var same bool
	err = tx.QueryRow(ctx, `
		SELECT version, graded_at, score = $2::int AND COALESCE(teacher_feedback, '') = $3 AND rubric_scores = $4::jsonb AND quick_comments = $5::jsonb
		       AND rubric_levels = $6::jsonb
		FROM grading_graderecord WHERE submission_id = $1`, sub.id, in.Score, in.Feedback, string(rubric), string(quick), string(levels)).Scan(&out.Version, &out.GradedAt, &same)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return out, fmt.Errorf("read the mark before: %w", err)
	}
	if !same && in.Version != nil && *in.Version != out.Version {
		return out, errOldPage
	}
	if _, err := tx.Exec(ctx, `DELETE FROM mark_drafts WHERE submission_id = $1`, sub.id); err != nil {
		return out, fmt.Errorf("clear the draft: %w", err)
	}
	if same {
		return out, nil
	}
	var score pgtype.Numeric
	if err := score.Scan(strconv.Itoa(in.Score)); err != nil {
		return out, fmt.Errorf("write the score: %w", err)
	}
	before, err := worknotes.MarkBefore(ctx, q, sub.id)
	if err != nil {
		return out, err
	}
	if before != nil && *before != float64(in.Score) && in.Reason == "" {
		return out, errNeedReason
	}
	if err := decideSuggestion(ctx, q, teacher, sub, in); err != nil {
		return out, err
	}
	row, err := q.UpsertTeacherGradeRecord(ctx, dbgen.UpsertTeacherGradeRecordParams{
		SubmissionID: sub.id, Score: score, TeacherFeedback: pgtype.Text{String: in.Feedback, Valid: true}, RubricScores: rubric, QuickComments: quick,
		MarkedByID: pgtype.Int8{Int64: teacher, Valid: true}, ChangeReason: in.Reason, RubricLevels: levels,
	})
	if err != nil {
		return out, fmt.Errorf("save the mark: %w", err)
	}
	out.Version, out.GradedAt = int(row.Version), row.GradedAt.Time
	if err := q.MarkTeacherSubmissionGraded(ctx, dbgen.MarkTeacherSubmissionGradedParams{ID: sub.id, TotalScore: score}); err != nil {
		return out, fmt.Errorf("mark the submission graded: %w", err)
	}
	if err := recordLevels(ctx, tx, teacher, sub, in.Levels); err != nil {
		return out, err
	}
	if err := tellAnalytics(ctx, tx, teacher, sub, in.Score); err != nil {
		return out, err
	}
	return out, worknotes.Marked(ctx, q, sub.id, before, float64(in.Score), in.Reason)
}

// tellAnalytics queues the mark for the Python analytics, in the transaction that keeps it.
func tellAnalytics(ctx context.Context, tx pgx.Tx, teacher int64, sub handIn, score int) error {
	payload, err := json.Marshal(map[string]any{
		"submission_id": sub.id, "assessment_id": sub.assessment, "score": score, "max_score": sub.maxScore, "graded_by": teacher,
	})
	if err != nil {
		return fmt.Errorf("write the mark's event: %w", err)
	}
	if _, err := tx.Exec(ctx, `
		INSERT INTO analytics_processing_events (event_id, event_type, learner_id, assessment_id, skill_code, subject_key, revision, payload, status, occurred_at)
		SELECT 'grade-sub-' || s.id, 'assignment_graded', s.student_id, a.id::text,
		       COALESCE('skill-subject-' || t.subject_id || '-t' || t.id, ''), COALESCE('subject-' || t.subject_id, ''), 1, $2::jsonb, 'pending', now()
		FROM assessments_submission s
		JOIN assessments_assessment a ON a.id = s.assessment_id
		LEFT JOIN curriculum_topic t ON t.id = a.topic_id
		WHERE s.id = $1
		ON CONFLICT (event_id) DO UPDATE SET revision = analytics_processing_events.revision + 1, payload = EXCLUDED.payload,
			status = 'pending', attempts = 0, last_error = '', occurred_at = now(), next_attempt_at = now()`, sub.id, string(payload)); err != nil {
		return fmt.Errorf("queue the mark for the analytics: %w", err)
	}
	return nil
}

// fitsRubric says whether marks fit the rubric the teacher wrote for the work. Work already marked under one of Maple's
// own rubrics, before the teacher's was kept, may still be corrected under those criteria; nothing else may use them.
func (h *Handler) fitsRubric(ctx context.Context, assessment, submission int64, scores map[string]int, total int) (bool, error) {
	lines, err := workrubric.Of(ctx, h.pool, assessment)
	if err != nil {
		return false, err
	}
	if workrubric.Given(scores) {
		return workrubric.Fits(lines, scores, total), nil
	}
	if len(lines) == 0 {
		return true, nil
	}
	keys := make([]string, 0, len(scores))
	for k := range scores {
		keys = append(keys, k)
	}
	var before bool
	if err := h.pool.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM grading_graderecord WHERE submission_id = $1 AND rubric_scores ?& $2::text[])`,
		submission, keys).Scan(&before); err != nil {
		return false, fmt.Errorf("read the marks given before: %w", err)
	}
	return before, nil
}

func (h *Handler) saveDraft(w http.ResponseWriter, r *http.Request) {
	user, sub, ok := h.openedWork(w, r)
	if !ok {
		return
	}
	var in draftIn
	if err := httpx.DecodeJSON(r, &in); err != nil {
		refuse(w, "Invalid draft payload.")
		return
	}
	mark := markIn{Feedback: in.Feedback, RubricScores: in.RubricScores, QuickComments: in.QuickComments, Levels: in.Levels, Reason: in.Reason}
	if in.Score != nil {
		mark.Score = *in.Score
	}
	if problem := mark.tidy(sub.maxScore); problem != "" {
		refuse(w, problem)
		return
	}
	if !h.keepsLevels(w, r, sub, &mark) || !h.allowsLevels(w, r, sub, mark.Levels) || in.Ready && !h.finished(w, r, sub, in.Score, mark) {
		return
	}
	rubric, quick, levels, err := mark.kept()
	if err != nil {
		failed(w, err)
		return
	}
	out := Draft{Score: in.Score, Feedback: mark.Feedback, RubricScores: mark.RubricScores, QuickComments: mark.QuickComments, Levels: mark.Levels, Reason: mark.Reason, Ready: in.Ready}
	if err := h.pool.QueryRow(r.Context(), `
		INSERT INTO mark_drafts (submission_id, score, teacher_feedback, rubric_scores, quick_comments, change_reason, ready, saved_by_id, rubric_levels)
		VALUES ($1, $2::int, $3, $4::jsonb, $5::jsonb, $6, $7, $8, $9::jsonb)
		ON CONFLICT (submission_id) DO UPDATE SET score = EXCLUDED.score, teacher_feedback = EXCLUDED.teacher_feedback, rubric_scores = EXCLUDED.rubric_scores,
			quick_comments = EXCLUDED.quick_comments, change_reason = EXCLUDED.change_reason, ready = EXCLUDED.ready, saved_by_id = EXCLUDED.saved_by_id,
			rubric_levels = EXCLUDED.rubric_levels, saved_at = now()
		RETURNING saved_at`, sub.id, in.Score, mark.Feedback, string(rubric), string(quick), mark.Reason, in.Ready, user.ID, string(levels)).Scan(&out.SavedAt); err != nil {
		failed(w, fmt.Errorf("keep the draft: %w", err))
		return
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}

// finished says whether a draft can be released as it stands: it has a score that fits the rubric, and a reason where
// it changes a mark the learner already has.
func (h *Handler) finished(w http.ResponseWriter, r *http.Request, sub handIn, score *int, mark markIn) bool {
	if score == nil {
		refuse(w, "Give the work a score before you finish marking it.")
		return false
	}
	if !h.allowsRubric(w, r, sub, mark) {
		return false
	}
	if mark.Reason != "" {
		return true
	}
	var changes bool
	if err := h.pool.QueryRow(r.Context(), `SELECT EXISTS (SELECT 1 FROM grading_graderecord WHERE submission_id = $1 AND score <> $2::int)`,
		sub.id, *score).Scan(&changes); err != nil {
		failed(w, fmt.Errorf("read the mark given: %w", err))
		return false
	}
	if changes {
		refuse(w, "Say why the mark changes.")
	}
	return !changes
}

func (h *Handler) dropDraft(w http.ResponseWriter, r *http.Request) {
	_, sub, ok := h.opened(w, r)
	if !ok {
		return
	}
	if _, err := h.pool.Exec(r.Context(), `DELETE FROM mark_drafts WHERE submission_id = $1`, sub.id); err != nil {
		failed(w, fmt.Errorf("set the draft aside: %w", err))
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// release gives every finished draft of one assignment to its learners together, or none of them.
func (h *Handler) release(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	user, ok := h.authorizeTeacher(ctx, w, r)
	if !ok {
		return
	}
	id, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	if err != nil || id <= 0 {
		refuse(w, "Invalid assignment id.")
		return
	}
	q := dbgen.New(h.pool)
	ws, ok := teacherscope.ResolveOrWrite(ctx, q, w, r, user)
	if !ok {
		return
	}
	work, err := q.GetTeacherGradingAssignmentByID(ctx, dbgen.GetTeacherGradingAssignmentByIDParams{
		ID: id, CreatedByID: pgtype.Int8{Int64: user.ID, Valid: true}, WorkspaceSchool: ws.Filter,
	})
	if errors.Is(err, pgx.ErrNoRows) {
		notFound(w, "Assignment")
		return
	}
	if err != nil {
		failed(w, err)
		return
	}
	released := 0
	if err := pgx.BeginFunc(ctx, h.pool, func(tx pgx.Tx) error {
		ready, err := readyDrafts(ctx, tx, id)
		if err != nil {
			return err
		}
		for _, d := range ready {
			if _, err := give(ctx, tx, user.ID, handIn{id: d.submission, assessment: id, maxScore: wholeMarks(work.MaxScore)}, d.mark); err != nil {
				return err
			}
		}
		released = len(ready)
		return nil
	}); err != nil {
		failed(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]int{"released": released})
}

type readyDraft struct {
	submission int64
	mark       markIn
}

func readyDrafts(ctx context.Context, tx pgx.Tx, assessment int64) ([]readyDraft, error) {
	rows, err := tx.Query(ctx, `
		SELECT d.submission_id, d.score::int, d.teacher_feedback, d.rubric_scores, d.quick_comments, d.rubric_levels, d.change_reason
		FROM mark_drafts d JOIN assessments_submission s ON s.id = d.submission_id
		WHERE s.assessment_id = $1 AND d.ready AND s.status <> 'returned' ORDER BY d.submission_id FOR UPDATE OF s, d`, assessment)
	if err != nil {
		return nil, fmt.Errorf("read the finished drafts: %w", err)
	}
	defer rows.Close()
	var out []readyDraft
	for rows.Next() {
		var d readyDraft
		if err := rows.Scan(&d.submission, &d.mark.Score, &d.mark.Feedback, &d.mark.RubricScores, &d.mark.QuickComments, &d.mark.Levels, &d.mark.Reason); err != nil {
			return nil, fmt.Errorf("read a finished draft: %w", err)
		}
		out = append(out, d)
	}
	return out, rows.Err()
}

// marks is every mark a hand-in was given, the one that counts first.
func (h *Handler) marks(w http.ResponseWriter, r *http.Request) {
	_, sub, ok := h.opened(w, r)
	if !ok {
		return
	}
	rows, err := h.pool.Query(r.Context(), `
		SELECT m.version, m.score::float8, m.feedback, m.rubric_scores, m.rubric_levels, m.change_reason, COALESCE(u.full_name, ''), m.marked_at, m.replaced_at
		FROM (SELECT version, score, COALESCE(teacher_feedback, '') AS feedback, rubric_scores, rubric_levels, change_reason, marked_by_id, graded_at AS marked_at,
		             NULL::timestamptz AS replaced_at
		      FROM grading_graderecord WHERE submission_id = $1
		      UNION ALL
		      SELECT version, score, teacher_feedback, rubric_scores, rubric_levels, change_reason, marked_by_id, marked_at, replaced_at
		      FROM mark_history WHERE submission_id = $1) m
		LEFT JOIN accounts_user u ON u.id = m.marked_by_id
		ORDER BY m.version DESC`, sub.id)
	if err != nil {
		failed(w, fmt.Errorf("read the marks given: %w", err))
		return
	}
	list, err := pgx.CollectRows(rows, pgx.RowToStructByPos[Mark])
	if err != nil {
		failed(w, fmt.Errorf("read the marks given: %w", err))
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"results": list})
}

type querier interface {
	Query(ctx context.Context, sql string, args ...any) (pgx.Rows, error)
}

// draftsOf is the teacher's unreleased marks for one assignment, by hand-in.
func draftsOf(ctx context.Context, pool querier, assessment int64) (map[int64]*Draft, error) {
	rows, err := pool.Query(ctx, `
		SELECT d.submission_id, d.score::int, d.teacher_feedback, d.rubric_scores, d.quick_comments, d.rubric_levels, d.change_reason, d.ready, d.saved_at
		FROM mark_drafts d JOIN assessments_submission s ON s.id = d.submission_id WHERE s.assessment_id = $1`, assessment)
	if err != nil {
		return nil, fmt.Errorf("read the drafts: %w", err)
	}
	defer rows.Close()
	out := map[int64]*Draft{}
	for rows.Next() {
		var id int64
		var d Draft
		if err := rows.Scan(&id, &d.Score, &d.Feedback, &d.RubricScores, &d.QuickComments, &d.Levels, &d.Reason, &d.Ready, &d.SavedAt); err != nil {
			return nil, fmt.Errorf("read a draft: %w", err)
		}
		out[id] = &d
	}
	return out, rows.Err()
}

// awaited is how many learners the work reaches, by the same classes that were told of it, and those who have not
// handed it in.
func awaited(ctx context.Context, pool querier, assessment int64) (int, []Learner, error) {
	rows, err := pool.Query(ctx, `
		WITH reached AS (
			SELECT l.student_id FROM assessment_classes t JOIN class_space_learners l ON l.space_id = t.space_id WHERE t.assessment_id = $1
			UNION
			SELECT e.student_id FROM assessment_classes t
			JOIN classes_classenrollment e ON e.enrolled_class_id = t.class_id AND e.status = 'active' WHERE t.assessment_id = $1)
		SELECT u.id, COALESCE(NULLIF(u.full_name, ''), u.email),
		       EXISTS (SELECT 1 FROM assessments_submission s WHERE s.assessment_id = $1 AND s.student_id = u.id AND s.status <> 'in_progress')
		FROM reached r JOIN accounts_user u ON u.id = r.student_id ORDER BY 2, 1`, assessment)
	if err != nil {
		return 0, nil, fmt.Errorf("read who the work is for: %w", err)
	}
	defer rows.Close()
	expected, missing := 0, []Learner{}
	for rows.Next() {
		var l Learner
		var handedIn bool
		if err := rows.Scan(&l.ID, &l.Name, &handedIn); err != nil {
			return 0, nil, fmt.Errorf("read who the work is for: %w", err)
		}
		expected++
		if !handedIn {
			missing = append(missing, l)
		}
	}
	return expected, missing, rows.Err()
}
