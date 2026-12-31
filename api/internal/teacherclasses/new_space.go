package teacherclasses

import (
	"context"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/schoolterm"
	"github.com/O-Mario88/maple-online-School/api/internal/teacherscope"
)

// What a class space of no school class is when its teacher doesn't say.
const (
	anyLevel   = "Mixed"
	anySubject = "Multiple Subjects"
)

// ClassChoice is one of the teacher's school classes a new space may be for. The space takes its level, subject and term.
type ClassChoice struct {
	ID         int64  `json:"id"`
	Title      string `json:"title"`
	GradeLevel string `json:"grade_level"`
	Subject    string `json:"subject"`
	School     string `json:"school"`
	TermTitle  string `json:"term_title"`
	TermDates  string `json:"term_dates"`
}

// NewSpace is what the New Class box starts from.
type NewSpace struct {
	// NeedsClass is whether a space here has to be for one of Classes: the school workspaces' rule.
	NeedsClass  bool          `json:"needs_class"`
	Classes     []ClassChoice `json:"classes"`
	GradeLevels []string      `json:"grade_levels"`
	Subjects    []string      `json:"subjects"`
	TermTitle   string        `json:"term_title"`
	TermDates   string        `json:"term_dates"`
}

func newSpace(ctx context.Context, q *dbgen.Queries, teacher int64, ws teacherscope.Workspace) (NewSpace, error) {
	out := NewSpace{NeedsClass: ws.School() != 0, Classes: []ClassChoice{}}
	rows, err := q.ListTeacherClassChoices(ctx, dbgen.ListTeacherClassChoicesParams{TeacherID: teacher, WorkspaceSchool: ws.Filter, WithStreams: true})
	if err != nil {
		return NewSpace{}, fmt.Errorf("the classes a space may be for: %w", err)
	}
	for _, r := range rows {
		c := ClassChoice{ID: r.ID, Title: r.Title, GradeLevel: r.GradeLevel, Subject: r.Subject, School: r.School,
			TermTitle: r.Term, TermDates: termDates(r.TermStarts, r.TermEnds)}
		out.Classes = append(out.Classes, c)
		if out.TermTitle == "" {
			out.TermTitle, out.TermDates = c.TermTitle, c.TermDates
		}
	}
	if out.TermTitle == "" {
		out.TermTitle = schoolterm.Usual(time.Now())
	}
	if out.GradeLevels, err = q.LevelNamesForTeacher(ctx, teacher); err != nil {
		return NewSpace{}, fmt.Errorf("the levels of the teacher's country: %w", err)
	}
	if out.Subjects, err = q.SubjectNamesForTeacher(ctx, teacher); err != nil {
		return NewSpace{}, fmt.Errorf("the subjects of the teacher's country: %w", err)
	}
	return out, nil
}

// termDates is a term's days as the page writes them: "2 Feb – 30 Apr", "" for a term with none.
func termDates(from, to pgtype.Date) string {
	if !from.Valid || !to.Valid {
		return ""
	}
	return from.Time.Format("2 Jan") + " – " + to.Time.Format("2 Jan")
}

// about is what a space says of itself.
type about struct{ grade, subject, term, dates string }

// fill puts in what the teacher left out: from the school class the space is for, else what stands for none.
func (a about) fill(ctx context.Context, q *dbgen.Queries, class pgtype.Int8) (about, error) {
	from := about{grade: anyLevel, subject: anySubject}
	if class.Valid {
		row, err := q.ClassForSpace(ctx, class.Int64)
		if err != nil {
			return about{}, fmt.Errorf("read the class the space is for: %w", err)
		}
		from = about{grade: row.GradeLevel, subject: row.Subject, term: row.Term, dates: termDates(row.TermStarts, row.TermEnds)}
	}
	if from.term == "" {
		from.term = schoolterm.Usual(time.Now())
	}
	if a.term == "" {
		a.term = from.term
	}
	if a.dates == "" && a.term == from.term {
		a.dates = from.dates
	}
	if a.grade == "" {
		a.grade = from.grade
	}
	if a.subject == "" {
		a.subject = from.subject
	}
	return a, nil
}
