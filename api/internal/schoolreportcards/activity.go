package schoolreportcards

import (
	"context"
	"fmt"
	"slices"
	"time"

	"github.com/jackc/pgx/v5"
)

const maxActivity = 8

// activityJSON is one thing that happened to the class's reports this term, as the phone's Recent Activity lists.
type activityJSON struct {
	Kind  string    `json:"kind"` // marks, moderation, signoff or publish
	Title string    `json:"title"`
	At    time.Time `json:"at"`
}

var signedTitles = map[string]string{
	stepModeration:   "Moderation completed",
	stepClassTeacher: "Class teacher approved the marks",
	stepHeadTeacher:  "Head teacher approved the term",
	"reopened":       "A mark changed, so the approvals are needed again",
}

// activity is the class's marks by subject, moderations, sign-offs (those of the class that signs for it) and publishing
// this term, newest first.
func activity(ctx context.Context, tx pgx.Tx, class *classJSON, signs, term int64, taught []subjectJSON) ([]activityJSON, error) {
	names := map[int64]string{}
	for _, s := range taught {
		names[s.ID] = s.Name
	}
	ids := make([]int64, len(taught))
	for i, s := range taught {
		ids[i] = s.ID
	}
	rows, err := tx.Query(ctx, `WITH marks AS (SELECT g.* FROM `+taken+` k JOIN grading_subjectgrade g ON g.student_id = k.student_id
		  AND g.assigned_class_id = k.home AND g.term_id = $2 AND g.subject_id = k.subject_id WHERE k.subject_id = ANY($4))
		SELECT 'marks', subject_id, '', max(finalized_at) FROM marks WHERE finalized_at IS NOT NULL GROUP BY subject_id
		UNION ALL SELECT 'moderation', g.subject_id, u.full_name, m.created_at FROM school_report_moderations m
		  JOIN marks g ON g.id = m.mark_id JOIN accounts_user u ON u.id = g.student_id
		UNION ALL SELECT 'signoff', NULL, step, created_at FROM school_report_signoffs WHERE class_id = $3 AND term_id = $2
		UNION ALL SELECT DISTINCT 'signoff', NULL::bigint, 'reopened', reopened_at FROM school_report_signoffs
		  WHERE class_id = $3 AND term_id = $2 AND reopened_at IS NOT NULL
		UNION ALL SELECT 'publish', NULL, '', max(rc.published_at) FROM grading_reportcard rc
		  WHERE rc.class_id = $3 AND rc.term_id = $2 AND rc.is_published HAVING max(rc.published_at) IS NOT NULL`, class.ID, term, signs, ids)
	if err != nil {
		return nil, fmt.Errorf("the class's activity: %w", err)
	}
	out, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (activityJSON, error) {
		var a activityJSON
		var subject *int64
		var detail string
		if err := row.Scan(&a.Kind, &subject, &detail, &a.At); err != nil {
			return a, err
		}
		subjectName := ""
		if subject != nil {
			subjectName = names[*subject]
		}
		switch a.Kind {
		case "marks":
			a.Title = fmt.Sprintf("%s %s marks entered", class.Name, subjectName)
		case "moderation":
			a.Title = fmt.Sprintf("%s's %s mark moderated", detail, subjectName)
		case "signoff":
			a.Title = signedTitles[detail]
		case "publish":
			a.Title = "Reports published"
		}
		return a, nil
	})
	if err != nil {
		return nil, fmt.Errorf("the class's activity: %w", err)
	}
	slices.SortStableFunc(out, func(a, b activityJSON) int { return b.At.Compare(a.At) })
	if len(out) > maxActivity {
		out = out[:maxActivity]
	}
	return out, nil
}
