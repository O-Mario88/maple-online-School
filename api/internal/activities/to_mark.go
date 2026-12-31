package activities

import (
	"context"
	"fmt"
	"slices"
	"time"

	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/teacherscope"
)

// ToMark counts the activities and project teams waiting for a teacher, as the marking page's two tabs list them, and
// how many of them are past their due date. workspace is one school's id, teacherscope.Personal for work outside every
// school, or 0 for all of it.
func ToMark(ctx context.Context, q *dbgen.Queries, teacher, workspace int64) (total, overdue int, err error) {
	schools, leads, err := teachesAndLeads(ctx, q, teacher)
	if err != nil {
		return 0, 0, err
	}
	in := func(ids []int64) []int64 {
		return slices.DeleteFunc(slices.Clone(ids), func(id int64) bool { return workspace != 0 && id != workspace })
	}
	now := time.Now()
	count := func(due pgtype.Timestamptz) {
		total++
		if due.Valid && due.Time.Before(now) {
			overdue++
		}
	}
	work, err := q.WaitingAttempts(ctx, dbgen.WaitingAttemptsParams{Schools: in(schools), Leads: in(leads), Assessor: teacher})
	if err != nil {
		return 0, 0, fmt.Errorf("activities to mark: %w", err)
	}
	for _, w := range work {
		if workspace == 0 || w.AtSchool == (workspace != teacherscope.Personal) {
			count(w.DueAt)
		}
	}
	if workspace == teacherscope.Personal {
		return total, overdue, nil // a project is always marked in a school
	}
	teams, err := q.TeamsWaiting(ctx, dbgen.TeamsWaitingParams{Schools: in(schools), Teacher: teacher})
	if err != nil {
		return 0, 0, fmt.Errorf("projects to mark: %w", err)
	}
	for _, t := range teams {
		count(t.DueAt)
	}
	return total, overdue, nil
}
