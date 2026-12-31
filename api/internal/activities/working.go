package activities

import (
	"context"
	"fmt"
	"net/http"
	"slices"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// The teacher's marks on the working of handed-in work (Edwin's marking workspace of 24 December 2026). A line of
// the learner's working is highlighted, ticked or crossed, and commented on. The marks are stored apart from the
// work, which is never changed, and belong to the hand-in they were made on. No learner is sent them.

const (
	partResponse    = "response"
	maxLineComment  = 500
	maxLineComments = 20
	maxWorkingLines = 1000
)

var lineMarks = []string{"tick", "cross"}

// WorkingLine is one line of a learner's working with the teacher's marks on it. Part is where the line is: the
// answer to one of the activity's tasks (solve.0, solve.1, …), with Task the task's place among them, or the
// plain-text answer (response), with Task null. Line counts the part's lines that are not blank, from 0.
type WorkingLine struct {
	Part        string        `json:"part"`
	Line        int16         `json:"line"`
	Task        *int          `json:"task"`
	Text        string        `json:"text"`
	Highlighted bool          `json:"highlighted"`
	Mark        *string       `json:"mark"`
	Comments    []LineComment `json:"comments"`
}

// LineComment is a teacher's comment on a line of working.
type LineComment struct {
	ID         int64     `json:"id"`
	Text       string    `json:"text"`
	AuthorName string    `json:"author_name"`
	WrittenAt  time.Time `json:"written_at"`
}

// LineMarkInput marks a line: highlighted or not, and ticked, crossed or neither.
type LineMarkInput struct {
	Part        string  `json:"part"`
	Line        int16   `json:"line"`
	Highlighted bool    `json:"highlighted"`
	Mark        *string `json:"mark"`
}

// LineCommentInput is a comment on a line.
type LineCommentInput struct {
	Part string `json:"part"`
	Line int16  `json:"line"`
	Text string `json:"text"`
}

// WorkingLines splits a learner's working into the lines a teacher may mark, unmarked: each answer of step-by-step
// work, or the plain-text answer of work written without steps. Blank lines are left out and each line is trimmed.
func WorkingLines(work *Work, response string) []WorkingLine {
	out := []WorkingLine{}
	add := func(part string, task *int, text string) {
		n := int16(0)
		for _, line := range strings.Split(text, "\n") {
			if line = strings.TrimSpace(line); line == "" || len(out) >= maxWorkingLines {
				continue
			}
			out = append(out, WorkingLine{Part: part, Line: n, Task: task, Text: line, Comments: []LineComment{}})
			n++
		}
	}
	if work == nil {
		add(partResponse, nil, response)
		return out
	}
	for i, answer := range work.Solve.Answers {
		task := i
		add(fmt.Sprintf("solve.%d", i), &task, answer)
	}
	return out
}

func lineAt(lines []WorkingLine, part string, line int16) int {
	return slices.IndexFunc(lines, func(l WorkingLine) bool { return l.Part == part && l.Line == line })
}

// working reads the lines of the attempt's current hand-in with the marks made on that hand-in. Work never handed
// in has no working to mark.
func working(ctx context.Context, q *dbgen.Queries, a Attempt) ([]WorkingLine, error) {
	if a.Submissions < 1 {
		return []WorkingLine{}, nil
	}
	lines := WorkingLines(a.Work, a.Response)
	marks, err := q.WorkMarks(ctx, dbgen.WorkMarksParams{AttemptID: a.ID, Submission: a.Submissions})
	if err != nil {
		return nil, fmt.Errorf("work marks: %w", err)
	}
	for _, m := range marks {
		if i := lineAt(lines, m.Part, m.Line); i >= 0 {
			lines[i].Highlighted = m.Highlighted
			if m.Mark.Valid {
				mark := m.Mark.String
				lines[i].Mark = &mark
			}
		}
	}
	comments, err := q.WorkComments(ctx, dbgen.WorkCommentsParams{AttemptID: a.ID, Submission: a.Submissions})
	if err != nil {
		return nil, fmt.Errorf("work comments: %w", err)
	}
	for _, c := range comments {
		if i := lineAt(lines, c.Part, c.Line); i >= 0 {
			lines[i].Comments = append(lines[i].Comments, LineComment{ID: c.ID, Text: c.Body, AuthorName: c.AuthorName, WrittenAt: c.CreatedAt.Time})
		}
	}
	return lines, nil
}

// onLine runs change on a line of handed-in work the person may assess, and answers with the work as it then reads.
func (s *store) onLine(ctx context.Context, user identity.User, id int64, part string, line int16,
	change func(q *dbgen.Queries, submission int32) error) (StaffAttempt, error) {
	schools, err := teachingSchools(ctx, dbgen.New(s.pool), user.ID)
	if err != nil {
		return StaffAttempt{}, err
	}
	var out StaffAttempt
	err = pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := dbgen.New(tx)
		work, err := staffAttempt(ctx, q, id, schools, user.ID)
		if err != nil {
			return err
		}
		switch {
		case work.Status == "in_progress" || work.Submissions < 1:
			return bad("Only work that is handed in can be marked.")
		case lineAt(work.Working, part, line) < 0:
			return bad("That line is not in the learner's working.")
		}
		if err := change(q, work.Submissions); err != nil {
			return err
		}
		out, err = staffAttempt(ctx, q, id, schools, user.ID)
		return err
	})
	return out, err
}

// markLine highlights a line of the working, and ticks or crosses it, or clears either.
func (s *store) markLine(ctx context.Context, user identity.User, id int64, in LineMarkInput) (StaffAttempt, error) {
	if in.Mark != nil && !slices.Contains(lineMarks, *in.Mark) {
		return StaffAttempt{}, bad("A line is ticked, crossed or left unmarked.")
	}
	return s.onLine(ctx, user, id, in.Part, in.Line, func(q *dbgen.Queries, submission int32) error {
		mark := pgtype.Text{}
		if in.Mark != nil {
			mark = pgtype.Text{String: *in.Mark, Valid: true}
		}
		if err := q.SetWorkMark(ctx, dbgen.SetWorkMarkParams{AttemptID: id, Submission: submission, Part: in.Part, Line: in.Line,
			Highlighted: in.Highlighted, Mark: mark, MarkedBy: int8Of(user.ID)}); err != nil {
			return fmt.Errorf("set work mark: %w", err)
		}
		return nil
	})
}

// commentLine adds a teacher's comment to a line of the working.
func (s *store) commentLine(ctx context.Context, user identity.User, id int64, in LineCommentInput) (StaffAttempt, error) {
	text := strings.TrimSpace(in.Text)
	switch {
	case text == "":
		return StaffAttempt{}, bad("Write the comment.")
	case len(text) > maxLineComment:
		return StaffAttempt{}, bad("Keep a comment under %d characters.", maxLineComment)
	}
	return s.onLine(ctx, user, id, in.Part, in.Line, func(q *dbgen.Queries, submission int32) error {
		n, err := q.CountWorkComments(ctx, dbgen.CountWorkCommentsParams{AttemptID: id, Submission: submission, Part: in.Part, Line: in.Line})
		if err != nil {
			return fmt.Errorf("count work comments: %w", err)
		}
		if n >= maxLineComments {
			return bad("A line holds up to %d comments.", maxLineComments)
		}
		if err := q.AddWorkComment(ctx, dbgen.AddWorkCommentParams{AttemptID: id, Submission: submission, Part: in.Part, Line: in.Line,
			AuthorID: int8Of(user.ID), Body: text}); err != nil {
			return fmt.Errorf("add work comment: %w", err)
		}
		return nil
	})
}

func (s *Service) markLine(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(r, "id")
	if !ok {
		notFound(w)
		return
	}
	var in LineMarkInput
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Send the line and how it is marked.")
		return
	}
	out, err := s.store.markLine(r.Context(), identity.UserFrom(r.Context()), id, in)
	write(w, http.StatusOK, out, err)
}

func (s *Service) commentLine(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(r, "id")
	if !ok {
		notFound(w)
		return
	}
	var in LineCommentInput
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Send the line and the comment.")
		return
	}
	out, err := s.store.commentLine(r.Context(), identity.UserFrom(r.Context()), id, in)
	write(w, http.StatusCreated, out, err)
}
