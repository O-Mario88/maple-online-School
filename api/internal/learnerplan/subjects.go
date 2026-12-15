package learnerplan

import (
	"context"
	"fmt"
	"slices"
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

// setUpSubjects are the subjects the learner chose when they set up their account.
func (h *Handler) setUpSubjects(ctx context.Context, userID int64) ([]string, error) {
	rows, err := h.pool.Query(ctx, `SELECT s.name FROM account_setup_subjects a JOIN curriculum_subject s ON s.id = a.subject_id
		WHERE a.account_id = $1 ORDER BY s.name`, userID)
	if err != nil {
		return nil, fmt.Errorf("read the learner's subjects: %w", err)
	}
	defer rows.Close()
	var out []string
	for rows.Next() {
		var name string
		if err := rows.Scan(&name); err != nil {
			return nil, fmt.Errorf("read the learner's subjects: %w", err)
		}
		out = append(out, name)
	}
	return out, rows.Err()
}
