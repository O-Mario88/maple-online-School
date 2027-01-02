package assignmentwork

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/solutiontext"
	"github.com/O-Mario88/maple-online-School/api/internal/worknotes"
)

// handedIn is a hand-in as it is kept, and what the teacher's marking page reads (text and filename first).
type handedIn struct {
	Text         string  `json:"text"`
	Filename     string  `json:"filename"`
	Title        string  `json:"title"`
	Solution     string  `json:"solution"`
	FinalAnswer  string  `json:"final_answer"`
	Code         string  `json:"code"`
	CodeLanguage string  `json:"code_language"`
	Graph        string  `json:"graph"`
	Files        []File  `json:"files"`
	UploadIDs    []int64 `json:"upload_ids"`
	// The learner's own thinking and the support they had, for work that asks for the steps.
	Support       string `json:"support,omitempty"`
	Understanding string `json:"understanding,omitempty"`
	Plan          string `json:"plan,omitempty"`
}

func (h *Handler) submit(w http.ResponseWriter, r *http.Request) {
	user, ok := learner(w, r)
	if !ok {
		return
	}
	in, err := readDraft(r)
	if err != nil {
		fail(w, "read the work", err)
		return
	}
	ctx := r.Context()
	var id int64
	status := http.StatusCreated
	err = pgx.BeginFunc(ctx, h.pool, func(tx pgx.Tx) error {
		var err error
		if id, err = Find(ctx, tx, user.ID, chi.URLParam(r, "ref")); err != nil {
			return err
		}
		fresh, err := h.handIn(ctx, tx, id, in)
		if err == nil && !fresh {
			status = http.StatusOK
		}
		return err
	})
	if err != nil {
		fail(w, "hand in the work", err)
		return
	}
	b, err := load(ctx, h.pool, id, false)
	if err != nil {
		fail(w, "read the hand-in back", err)
		return
	}
	writeStanding(w, status, b)
}

// handIn saves the work and hands it in. fresh is false when the very same work is already in, as when Submit is
// pressed twice.
func (h *Handler) handIn(ctx context.Context, tx pgx.Tx, id int64, in draftIn) (fresh bool, err error) {
	b, err := load(ctx, tx, id, true)
	if err != nil {
		return false, err
	}
	if b.work.Status == statusGraded {
		return false, errMarked
	}
	proposed := b
	for _, f := range []struct{ to, from *string }{{&proposed.work.Solution, in.Solution}, {&proposed.work.FinalAnswer, in.FinalAnswer},
		{&proposed.work.Code, in.Code}, {&proposed.work.CodeLanguage, in.CodeLanguage}} {
		if f.from != nil {
			*f.to = *f.from
		}
	}
	if proposed.work.Thinking != nil {
		said := *proposed.work.Thinking
		if in.Understanding != nil {
			said.Understanding = *in.Understanding
		}
		if in.Plan != nil {
			said.Plan = *in.Plan
		}
		proposed.work.Thinking = &said
	}
	c, err := h.current(ctx, tx, proposed)
	if err != nil {
		return false, err
	}
	content, ids, err := c.handedIn()
	if err != nil {
		return false, err
	}
	same, err := alreadyIn(ctx, tx, b, content)
	if err != nil {
		return false, err
	}
	if same && b.work.Returned != nil {
		return false, errUnchanged
	}
	if same {
		return false, nil
	}
	if err := b.refuses(); err != nil {
		return false, err
	}
	if b.work.Closed {
		return false, errClosed
	}
	// On the bell the work goes in as it is.
	viva := b.vivaRequired && !(b.work.Timed.rung(time.Now()) && !c.empty(b.spoken))
	if missing := c.missing(viva, b.spoken); len(missing) > 0 {
		return false, refusal{status: http.StatusConflict, code: "incomplete", detail: missingDetail(missing), missing: missing}
	}
	if err := h.save(ctx, tx, b, in); err != nil {
		return false, err
	}
	return true, record(ctx, tx, b, content, ids, nil)
}

// alreadyIn says whether the last hand-in was this very work.
func alreadyIn(ctx context.Context, tx pgx.Tx, b brief, content []byte) (bool, error) {
	var same bool
	err := tx.QueryRow(ctx, `SELECT content = $3::jsonb FROM learner_work_submissions
		WHERE learner_user_id = $1 AND assignment_ref = $2 ORDER BY id DESC LIMIT 1`, b.learner, b.ref, string(content)).Scan(&same)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return false, fmt.Errorf("read the last hand-in: %w", err)
	}
	return same, nil
}

// record keeps the hand-in, gives the teacher the one paper they mark, and clears the draft. at is when it came in;
// nil is now.
func record(ctx context.Context, tx pgx.Tx, b brief, content []byte, ids []int64, at *time.Time) error {
	var receipt string
	if err := tx.QueryRow(ctx, `INSERT INTO learner_work_submissions (learner_user_id, assignment_ref, response_text, content, upload_ids, submitted_at)
			VALUES ($1, $2, $3::jsonb ->> 'text', $3::jsonb, $4, COALESCE($5, now())) RETURNING 'MA-' || lpad(id::text, 5, '0')`,
		b.learner, b.ref, string(content), ids, at).Scan(&receipt); err != nil {
		return fmt.Errorf("keep the hand-in: %w", err)
	}
	if _, err := tx.Exec(ctx, `UPDATE learner_assignment_briefs SET attempts_used = attempts_used + 1, status = 'submitted', receipt_code = $2, updated_at = now() WHERE id = $1`, b.id, receipt); err != nil {
		return fmt.Errorf("count the attempt: %w", err)
	}
	if b.assessment == nil {
		return nil
	}
	tag, err := tx.Exec(ctx, `UPDATE assessments_submission SET status = 'submitted', submitted_at = COALESCE($4, now()), answers_data = $3::jsonb
		WHERE id = (SELECT id FROM assessments_submission WHERE assessment_id = $1 AND student_id = $2 ORDER BY id DESC LIMIT 1)`, *b.assessment, b.learner, string(content), at)
	if err == nil && tag.RowsAffected() == 0 {
		_, err = tx.Exec(ctx, `INSERT INTO assessments_submission (assessment_id, student_id, status, submitted_at, answers_data)
			VALUES ($1, $2, 'submitted', COALESCE($4, now()), $3::jsonb)`, *b.assessment, b.learner, string(content), at)
	}
	if err != nil {
		return fmt.Errorf("give the teacher the paper: %w", err)
	}
	if _, err := tx.Exec(ctx, `DELETE FROM learner_work_drafts WHERE assessment_id = $1 AND student_id = $2`, *b.assessment, b.learner); err != nil {
		return fmt.Errorf("clear the draft: %w", err)
	}
	if _, err := tx.Exec(ctx, `UPDATE work_returns t SET came_back_at = now() FROM assessments_submission s
		WHERE s.id = t.submission_id AND s.assessment_id = $1 AND s.student_id = $2 AND t.came_back_at IS NULL`, *b.assessment, b.learner); err != nil {
		return fmt.Errorf("close the return: %w", err)
	}
	return worknotes.HandedIn(ctx, tx, *b.assessment, b.learner)
}

// empty says whether there is nothing of the learner's to hand in.
func (c content) empty(spoken bool) bool {
	return len(c.missing(false, spoken)) > 0 || spoken && c.voice() == nil
}

// missing is what the work still needs before it can be handed in. Spoken work needs its recording and nothing else.
func (c content) missing(viva, spoken bool) []string {
	out := []string{}
	if !spoken && !c.typed() && strings.TrimSpace(c.Code) == "" && len(c.scans()) == 0 && len(c.attached()) == 0 {
		out = append(out, checkWork)
	}
	if viva && c.voice() == nil {
		out = append(out, checkViva)
	}
	return out
}

func missingDetail(missing []string) string {
	switch strings.Join(missing, " ") {
	case checkWork:
		return "There is no work to hand in yet. Type your solution, scan your pages or upload a file."
	case checkViva:
		return "Your teacher asked for a viva. Record it, then submit."
	}
	return "Add your work and record your viva, then submit."
}

// typed says whether the solution holds writing beyond its headings.
func (c content) typed() bool {
	if strings.TrimSpace(c.FinalAnswer) != "" {
		return true
	}
	for _, b := range solutiontext.Parse(c.Solution) {
		if b.Kind != solutiontext.Title && b.Kind != solutiontext.Heading && b.Kind != solutiontext.Figure && strings.TrimSpace(solutiontext.PlainRuns(b.Runs)) != "" {
			return true
		}
	}
	return false
}

// handedIn is the work as it is kept, and the uploads it holds.
func (c content) handedIn() ([]byte, []int64, error) {
	files, err := c.files("")
	if err != nil {
		return nil, nil, err
	}
	ids := make([]int64, 0, len(c.uploads))
	for _, u := range c.uploads {
		ids = append(ids, u.ID)
	}
	parts := c.thinking.words()
	if c.typed() {
		parts = append(parts, solutiontext.Plain(solutiontext.Parse(c.Solution)))
	}
	if code := strings.TrimSpace(c.Code); code != "" {
		parts = append(parts, "Code ("+c.CodeLanguage+")\n"+code)
	}
	if answer := strings.TrimSpace(c.FinalAnswer); answer != "" {
		parts = append(parts, "Final answer: "+solutiontext.Plain(solutiontext.Parse(answer)))
	}
	in := handedIn{Text: strings.Join(parts, "\n\n"), Title: c.Title, Solution: c.Solution, FinalAnswer: c.FinalAnswer, Code: c.Code,
		CodeLanguage: c.CodeLanguage, Graph: c.Graph, Files: files, UploadIDs: ids}
	if t := c.thinking; t != nil {
		in.Support, in.Understanding, in.Plan = t.Mode, strings.TrimSpace(t.Understanding), strings.TrimSpace(t.Plan)
	}
	if len(files) > 0 {
		in.Filename = files[0].Name
	}
	raw, err := json.Marshal(in)
	if err != nil {
		return nil, nil, fmt.Errorf("write the hand-in: %w", err)
	}
	return raw, ids, nil
}
