package assignmentwork

import (
	"context"
	"encoding/json"
	"fmt"
	"log/slog"
	"net/http"
	"strconv"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/identity"
)

// Attempt is one time a learner handed the work in, kept as it was. LateSeconds is how long after it was due, 0 in
// time; work done again after a return is due when the return asked for it.
type Attempt struct {
	Number      int        `json:"number"`
	HandedInAt  *time.Time `json:"handed_in_at"`
	LateSeconds int64      `json:"late_seconds"`
	// Understanding and Plan are what the learner wrote before starting.
	Understanding string `json:"understanding"`
	Plan          string `json:"plan"`
	AnswerText    string `json:"answer_text"`
	Solution      string `json:"solution"`
	FinalAnswer   string `json:"final_answer"`
	Graph         string `json:"graph"`
	Code          string `json:"code"`
	CodeLanguage  string `json:"code_language"`
	Files         []File `json:"files"`
}

// Every hand-in of each learner's work, the first one first. Work with no kept hand-ins, such as an answer given
// before they were kept, is the one the teacher marks.
const attemptsSQL = `
	SELECT s.id, COALESCE(kept.submitted_at, s.submitted_at) AS at, COALESCE(back.hand_in_by, a.due_at) AS due, COALESCE(kept.content, s.answers_data)
	FROM assessments_submission s
	JOIN assessments_assessment a ON a.id = s.assessment_id
	LEFT JOIN learner_assignment_briefs b ON b.assessment_id = a.id AND b.learner_user_id = s.student_id
		AND s.id = (SELECT max(o.id) FROM assessments_submission o WHERE o.assessment_id = a.id AND o.student_id = s.student_id)
	LEFT JOIN learner_work_submissions kept ON kept.learner_user_id = s.student_id AND kept.assignment_ref = b.ref_key
	LEFT JOIN LATERAL (SELECT t.hand_in_by FROM work_returns t WHERE t.submission_id = s.id AND t.came_back_at IS NOT NULL
	                   AND t.came_back_at <= COALESCE(kept.submitted_at, s.submitted_at) ORDER BY t.id DESC LIMIT 1) back ON true
	WHERE s.assessment_id = $1 AND ($2::bigint = 0 OR s.student_id = $2) AND s.status <> 'in_progress'
	ORDER BY s.id, kept.id`

// Attempts is every attempt at one assignment, by the hand-in its teacher marks. A learner of 0 asks for everyone's.
// path is where the files of a hand-in's attempt are opened.
func Attempts(ctx context.Context, q db, assessment, learner int64, path func(submission int64, number int) string) (map[int64][]Attempt, error) {
	rows, err := q.Query(ctx, attemptsSQL, assessment, learner)
	if err != nil {
		return nil, fmt.Errorf("read the attempts: %w", err)
	}
	defer rows.Close()
	out := map[int64][]Attempt{}
	for rows.Next() {
		var submission int64
		var at, due *time.Time
		var raw []byte
		if err := rows.Scan(&submission, &at, &due, &raw); err != nil {
			return nil, fmt.Errorf("read an attempt: %w", err)
		}
		var in handedIn
		if err := json.Unmarshal(raw, &in); err != nil {
			// An answer kept in another shape is still an attempt; the page reads its words its own way.
			slog.Warn("assignment work: read an attempt", "submission", submission, "err", err)
		}
		n := len(out[submission]) + 1
		out[submission] = append(out[submission], Attempt{Number: n, HandedInAt: at, LateSeconds: lateBy(at, due), Understanding: in.Understanding, Plan: in.Plan,
			AnswerText: in.Text, Solution: in.Solution, FinalAnswer: in.FinalAnswer, Graph: in.Graph, Code: in.Code, CodeLanguage: in.CodeLanguage,
			Files: filesUnder(path(submission, n), in.Files)})
	}
	return out, rows.Err()
}

// lateness is how late the learner's newest hand-in came in.
func (h *Handler) lateness(ctx context.Context, assessment, learner int64) (int64, error) {
	attempts, err := Attempts(ctx, h.pool, assessment, learner, TeacherAttemptPath)
	if err != nil {
		return 0, err
	}
	late := int64(0)
	for _, tries := range attempts {
		late = tries[len(tries)-1].LateSeconds
	}
	return late, nil
}

func lateBy(at, due *time.Time) int64 {
	if at == nil || due == nil || !at.After(*due) {
		return 0
	}
	return max(1, int64(at.Sub(*due).Seconds()))
}

// TeacherAttemptPath is where the teacher who set the work opens the files of one attempt.
func TeacherAttemptPath(submission int64, number int) string {
	return fmt.Sprintf("%s%d/attempts/%d/files/", pathSubmissions, submission, number)
}

// LearnerAttemptPath is where a learner opens the files of their own attempts at the work ref names.
func LearnerAttemptPath(ref string) func(int64, int) string {
	return func(_ int64, number int) string {
		return fmt.Sprintf("%s%s/attempts/%d/files/", pathAssignments, ref, number)
	}
}

const attemptSQL = `
	SELECT kept.content, kept.learner_user_id
	FROM learner_assignment_briefs b
	JOIN learner_work_submissions kept ON kept.learner_user_id = b.learner_user_id AND kept.assignment_ref = b.ref_key
	WHERE b.id = $1 ORDER BY kept.id OFFSET $2 LIMIT 1`

// openAttemptFile opens one of the files of a learner's own attempt.
func (h *Handler) openAttemptFile(w http.ResponseWriter, r *http.Request) {
	user, ok := learner(w, r)
	if !ok {
		return
	}
	ctx := r.Context()
	brief, err := Find(ctx, h.pool, user.ID, chi.URLParam(r, "ref"))
	if err == nil {
		err = h.serveAttempt(ctx, w, r, brief)
	}
	if err != nil {
		fail(w, "open an attempt's file", err)
	}
}

// openTeacherAttemptFile opens one of the files of an attempt, for the teacher who set the work.
func (h *Handler) openTeacherAttemptFile(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	err := error(pgx.ErrNoRows)
	if id, bad := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64); bad == nil {
		var brief int64
		err = h.pool.QueryRow(ctx, `SELECT b.id FROM assessments_submission s JOIN assessments_assessment a ON a.id = s.assessment_id
			JOIN learner_assignment_briefs b ON b.assessment_id = a.id AND b.learner_user_id = s.student_id
			WHERE s.id = $1 AND a.created_by_id = $2`, id, identity.UserFrom(ctx).ID).Scan(&brief)
		if err == nil {
			err = h.serveAttempt(ctx, w, r, brief)
		}
	}
	if err != nil {
		fail(w, "open an attempt's file", err)
	}
}

func (h *Handler) serveAttempt(ctx context.Context, w http.ResponseWriter, r *http.Request, brief int64) error {
	n, err := strconv.Atoi(chi.URLParam(r, "n"))
	if err != nil || n < 1 {
		return pgx.ErrNoRows
	}
	return h.serveKept(ctx, w, chi.URLParam(r, "key"), attemptSQL, brief, n-1)
}
