package learnerplan

import (
	"context"
	"fmt"
	"slices"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/learnerwork"
)

// Before is a subject's progress made before Maple kept the learner's records (0 to 1), and the topic the
// plan has them on next. Stored with the learner's plan; the app shows the greater of this and the
// coverage their records show.
type Before struct {
	Name     string  `json:"name"`
	Progress float64 `json:"progress"`
	Next     string  `json:"next"`
}

// SubjectRow is a subject in the plan.
type SubjectRow struct {
	Name           string  `json:"name"`
	ProgressBefore float64 `json:"progress_before"`
	Next           string  `json:"next"`
	// Average is the share of the marks the learner earned on marked work in the subject; null with none marked.
	Average *float64 `json:"average"`
}

// withAverages gives each subject the learner's average on the work marked in it.
func withAverages(rows []SubjectRow, work []learnerwork.Work) []SubjectRow {
	out := slices.Clone(rows)
	for i, row := range out {
		var sum float64
		marked := 0
		for _, w := range work {
			if w.Subject == row.Name && w.Score != nil && w.MaxScore > 0 {
				sum += *w.Score / w.MaxScore
				marked++
			}
		}
		if marked > 0 {
			average := sum / float64(marked)
			out[i].Average = &average
		}
	}
	return out
}

// subjectRows are the subjects the learner set up, in the order the plan had them and then the rest,
// followed by those they added to the plan, each once.
func subjectRows(setUp []string, before []Before, added []string) []SubjectRow {
	rank := func(name string) int {
		if i := slices.IndexFunc(before, func(b Before) bool { return b.Name == name }); i >= 0 {
			return i
		}
		return len(before)
	}
	ordered := slices.Clone(setUp)
	slices.SortStableFunc(ordered, func(a, b string) int { return rank(a) - rank(b) })
	rows := []SubjectRow{}
	for _, name := range append(ordered, added...) {
		if slices.ContainsFunc(rows, func(r SubjectRow) bool { return r.Name == name }) {
			continue
		}
		row := SubjectRow{Name: name}
		if i := rank(name); i < len(before) {
			row.ProgressBefore, row.Next = before[i].Progress, before[i].Next
		}
		rows = append(rows, row)
	}
	return rows
}

// ownSubjects are the subjects the learner chose when they set up their account, else the ones their school's classes
// teach them.
func (h *Handler) ownSubjects(ctx context.Context, userID int64) ([]string, error) {
	rows, err := h.pool.Query(ctx, `
		WITH chosen AS (SELECT subject_id FROM account_setup_subjects WHERE account_id = $1),
		taught AS (SELECT o.subject_id FROM classes_classenrollment e JOIN classes_class c ON c.id = e.enrolled_class_id
		             JOIN institutions_institutionsubject o ON o.id = c.institution_subject_id
		            WHERE e.student_id = $1 AND e.status = 'active' AND NOT EXISTS (SELECT 1 FROM chosen))
		SELECT DISTINCT s.name FROM (SELECT subject_id FROM chosen UNION SELECT subject_id FROM taught) own
		  JOIN curriculum_subject s ON s.id = own.subject_id ORDER BY s.name`, userID)
	if err != nil {
		return nil, fmt.Errorf("read the learner's subjects: %w", err)
	}
	out, err := pgx.CollectRows(rows, pgx.RowTo[string])
	if err != nil {
		return nil, fmt.Errorf("read the learner's subjects: %w", err)
	}
	return out, nil
}
