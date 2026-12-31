package teachergrading

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/assignmentwork"
	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/worknotes"
)

const (
	statusReturned = "returned"
	maxReturnNote  = 1000
)

var (
	errMarkedAlready   = errors.New("the work has a mark")
	errReturnedAlready = errors.New("the work is already with the learner")
)

// Return is one time a hand-in went back to its learner for changes, with the work as it was then.
type Return struct {
	ID         int64      `json:"id"`
	Note       string     `json:"note"`
	HandInBy   time.Time  `json:"hand_in_by"`
	ReturnedAt time.Time  `json:"returned_at"`
	HandedInAt *time.Time `json:"handed_in_at"`
	// CameBackAt is null while the learner still has it.
	CameBackAt   *time.Time            `json:"came_back_at"`
	AnswerText   string                `json:"answer_text"`
	Solution     string                `json:"solution"`
	FinalAnswer  string                `json:"final_answer"`
	Graph        string                `json:"graph"`
	Code         string                `json:"code"`
	CodeLanguage string                `json:"code_language"`
	Files        []assignmentwork.File `json:"files"`
}

type returnIn struct {
	Note     string    `json:"note"`
	HandInBy time.Time `json:"hand_in_by"`
}

// tidy trims the request and says what is wrong with it, "" when nothing is.
func (in *returnIn) tidy(now time.Time) string {
	in.Note = strings.TrimSpace(in.Note)
	switch {
	case in.Note == "":
		return "Say what to change."
	case utf8.RuneCountInString(in.Note) > maxReturnNote:
		return "Say what to change in up to 1,000 characters."
	case !in.HandInBy.After(now):
		return "Choose a time to hand it in again that is still to come."
	}
	return ""
}

// returnWork sends a hand-in back to its learner with what to change. It gives no mark, and keeps the work as it was.
func (h *Handler) returnWork(w http.ResponseWriter, r *http.Request) {
	user, sub, ok := h.openedWork(w, r)
	if !ok {
		return
	}
	var in returnIn
	if err := httpx.DecodeJSON(r, &in); err != nil {
		refuse(w, "Say what to change, and by when.")
		return
	}
	if problem := in.tidy(time.Now()); problem != "" {
		refuse(w, problem)
		return
	}
	err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error { return giveBack(r.Context(), tx, user.ID, sub, in) })
	switch {
	case errors.Is(err, errMarkedAlready):
		httpx.WriteError(w, http.StatusConflict, "marked", "This work has a mark already. Correct the mark instead.")
	case errors.Is(err, errReturnedAlready):
		httpx.WriteError(w, http.StatusConflict, "returned", "This work is already back with the learner.")
	case err != nil:
		failed(w, err)
	default:
		w.WriteHeader(http.StatusNoContent)
	}
}

func giveBack(ctx context.Context, tx pgx.Tx, teacher int64, sub handIn, in returnIn) error {
	q := dbgen.New(tx)
	if err := q.LockSubmission(ctx, sub.id); err != nil {
		return fmt.Errorf("hold the submission: %w", err)
	}
	var status string
	var marked bool
	if err := tx.QueryRow(ctx, `SELECT s.status, EXISTS (SELECT 1 FROM grading_graderecord g WHERE g.submission_id = s.id)
		FROM assessments_submission s WHERE s.id = $1`, sub.id).Scan(&status, &marked); err != nil {
		return fmt.Errorf("read where the work stands: %w", err)
	}
	if marked || status == "graded" {
		return errMarkedAlready
	}
	if status == statusReturned {
		return errReturnedAlready
	}
	if _, err := tx.Exec(ctx, `INSERT INTO work_returns (submission_id, note, hand_in_by, answers, handed_in_at, returned_by_id)
		SELECT id, $2, $3, answers_data, submitted_at, $4 FROM assessments_submission WHERE id = $1`, sub.id, in.Note, in.HandInBy, teacher); err != nil {
		return fmt.Errorf("keep the work as it was: %w", err)
	}
	if _, err := tx.Exec(ctx, `UPDATE assessments_submission SET status = 'returned' WHERE id = $1`, sub.id); err != nil {
		return fmt.Errorf("return the work: %w", err)
	}
	// A mark finished for the work as it was must not be released for work still to come.
	if _, err := tx.Exec(ctx, `UPDATE mark_drafts SET ready = false WHERE submission_id = $1`, sub.id); err != nil {
		return fmt.Errorf("hold the draft mark: %w", err)
	}
	return worknotes.Returned(ctx, tx, sub.id, in.Note, in.HandInBy)
}

// returnsOf is every time work of one assignment was returned, by hand-in, the first one first.
func returnsOf(ctx context.Context, pool querier, assessment int64) (map[int64][]Return, error) {
	rows, err := pool.Query(ctx, `SELECT t.submission_id, t.id, t.note, t.hand_in_by, t.returned_at, t.handed_in_at, t.came_back_at, t.answers
		FROM work_returns t JOIN assessments_submission s ON s.id = t.submission_id WHERE s.assessment_id = $1 ORDER BY t.id`, assessment)
	if err != nil {
		return nil, fmt.Errorf("read the work returned: %w", err)
	}
	defer rows.Close()
	out := map[int64][]Return{}
	for rows.Next() {
		var sub int64
		var t Return
		var answers json.RawMessage
		if err := rows.Scan(&sub, &t.ID, &t.Note, &t.HandInBy, &t.ReturnedAt, &t.HandedInAt, &t.CameBackAt, &answers); err != nil {
			return nil, fmt.Errorf("read work returned: %w", err)
		}
		was := parseAnswersData(answers)
		t.AnswerText, t.Solution, t.FinalAnswer, t.Graph = was.answerText, was.solution, was.finalAnswer, was.graph
		t.Code, t.CodeLanguage, t.Files = was.code, was.codeLanguage, assignmentwork.ReturnedFiles(sub, t.ID, was.files)
		out[sub] = append(out[sub], t)
	}
	return out, rows.Err()
}
