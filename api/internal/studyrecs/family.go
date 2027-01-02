package studyrecs

import (
	"context"
	"fmt"
	"slices"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/inbox"
	"github.com/O-Mario88/maple-online-School/api/internal/outcomemarks"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/schoolday"
)

const (
	// Where a parent reads what was set for a child and how to help: a parent of two opens on the right one.
	familyLink = "/family/academics?learner=%d"
	// A reminder still goes out this long after the time the parent chose, if Maple was down then.
	familyWindow = 3 * time.Hour
	familyBatch  = 100
)

// homeAction is the practical way to help the teacher wrote, or setting aside the time where they wrote none.
func homeAction(prompt string, minutes int, title string) string {
	if prompt != "" {
		return prompt
	}
	return fmt.Sprintf("Help set aside %d quiet minutes for %s.", minutes, title)
}

func firstName(full string) string {
	if parts := strings.Fields(full); len(parts) > 0 {
		return parts[0]
	}
	return "Your child"
}

// tellFamilies tells each learner's confirmed parents what was set and how they can help. The teacher's own note stays
// theirs.
func tellFamilies(ctx context.Context, q *dbgen.Queries, teacherName, title string, in Input, to []recipient) error {
	due := ""
	if at, err := time.Parse(time.DateOnly, in.DueOn); err == nil {
		due = ", due " + at.Format("Mon, 2 Jan")
	}
	for _, r := range to {
		note := inbox.Note{Kind: "assignment", Title: fmt.Sprintf("Study set for %s: %s", firstName(r.Name), in.Subject), Link: fmt.Sprintf(familyLink, r.Learner),
			Body: fmt.Sprintf("%s set %s for %s, about %d minutes%s. How you can help: %s", teacherName, title, unended(in.Skill), in.EffortMinutes, due,
				homeAction(in.ParentPrompt, in.EffortMinutes, title))}
		if err := inbox.NotifyParents(ctx, q, r.Learner, note); err != nil {
			return err
		}
	}
	return nil
}

// toldOf is what the teacher reads of a parent's action, or nil when it asks nothing of them: a time chosen, help this
// parent has already said they gave, or that they have seen it, which the teacher's Support list shows instead.
func toldOf(action string, again bool, parentName, child, skill, said string) *inbox.Note {
	note := inbox.Note{Kind: noteKind, Title: "A parent asked about your study task", Link: teacherLink}
	switch {
	case slices.Contains(parentToldKind, action):
		what := "asked for help"
		if action == "other_format" {
			what = "asked for another format"
		}
		note.Body = fmt.Sprintf("%s, %s's parent, %s with %s.", parentName, child, what, unended(skill))
	case action == parentTried && !again:
		note.Title = "A parent helped with your study task"
		note.Body = fmt.Sprintf("%s, %s's parent, helped them at home with %s. It isn't marked by this.", parentName, child, unended(skill))
	default:
		return nil
	}
	if said != "" {
		note.Body += " \u201c" + said + "\u201d"
	}
	return &note
}

// setTogether names what a teacher set at one time on the same thing, so that a parent answers it once.
const setTogether = `md5(concat_ws(':', r.author_id, r.subject, r.purpose, COALESCE(r.competency_id::text, r.skill),
	(r.created_at AT TIME ZONE 'Africa/Kampala')::date, r.due_on, r.review_on))`

// Improvement is an outcome marked work shows the child doing better in since a teacher set study on it. Before and
// After are null where that work was judged by a level alone.
type Improvement struct {
	Subject   string `json:"subject"`
	Skill     string `json:"skill"`
	Before    *int   `json:"before"`
	After     *int   `json:"after"`
	CheckedOn string `json:"checked_on"`
	// NextOn is the day they show it once more, or empty. Kept is whether they already have.
	NextOn string `json:"next_on"`
	Kept   bool   `json:"kept"`
}

const (
	// An improvement stays on a parent's page this long after the work that showed it.
	improvedFor  = 28 * 24 * time.Hour
	improvedMost = 3
)

// Improved is what the child has lately done better in after study, newest first, an outcome once.
func (s *Store) Improved(ctx context.Context, learner int64) ([]Improvement, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT x.subject, x.skill, x.before, x.after, to_char(x.worked_at AT TIME ZONE 'Africa/Kampala', 'YYYY-MM-DD'), x.next_on, x.kept
		FROM (
		    SELECT DISTINCT ON (r.competency_id) r.subject, COALESCE(t.name, r.skill) AS skill, round(`+outcomemarks.PercentOn("first")+`)::int AS before,
		           round(`+outcomemarks.PercentOn("later")+`)::int AS after, later.worked_at, COALESCE(to_char(rr.next_check_on, 'YYYY-MM-DD'), '') AS next_on, rr.state = 'retained' AS kept
		    FROM study_recommendation_recipients rr JOIN study_recommendations r ON r.id = rr.recommendation_id AND r.status = 'active'
		    JOIN competency_evidence_work later ON later.id = rr.result_id LEFT JOIN competency_evidence first ON first.id = rr.evidence_id
		    LEFT JOIN curriculum_topiccompetency o ON o.id = r.competency_id LEFT JOIN curriculum_topic t ON t.id = o.topic_id
		    WHERE rr.learner_id = $1 AND rr.state IN ('reassessed', 'retained') AND rr.result = 'improved' AND NOT rr.slipped AND later.worked_at > $2
		    ORDER BY r.competency_id, later.worked_at DESC, r.id DESC
		) x ORDER BY x.worked_at DESC, x.skill LIMIT $3`, learner, schoolday.Now().Add(-improvedFor), improvedMost)
	if err != nil {
		return nil, fmt.Errorf("what the child improved in: %w", err)
	}
	out, err := pgx.CollectRows(rows, pgx.RowToStructByPos[Improvement])
	if err != nil {
		return nil, fmt.Errorf("what the child improved in: %w", err)
	}
	for i, x := range out {
		// Harder work can be marked lower and still show more: the level says so, the two percentages would not.
		if x.Before == nil || x.After == nil || *x.After <= *x.Before {
			out[i].Before, out[i].After = nil, nil
		}
	}
	return out, nil
}

// RemindFamilies tells each parent whose chosen time has come what they meant to do with their child, once, and says how
// many it told. A time they changed, study they have done or that is no longer set, and a link that has ended are passed by.
func RemindFamilies(ctx context.Context, pool *pgxpool.Pool, now time.Time) (int, error) {
	sent := 0
	err := pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		rows, err := tx.Query(ctx, `
			WITH due AS (
			    SELECT a.id FROM study_support_actions a
			     WHERE a.action = 'schedule' AND a.reminded_at IS NULL AND a.scheduled_for <= $1 AND a.scheduled_for > $2
			     ORDER BY a.scheduled_for, a.id LIMIT $3 FOR UPDATE SKIP LOCKED
			), told AS (
			    UPDATE study_support_actions a SET reminded_at = $1 FROM due WHERE a.id = due.id RETURNING a.*
			)
			SELECT t.parent_id, t.learner_id, u.full_name, r.skill, r.parent_prompt, r.effort_minutes, r.resource_title
			  FROM told t
			  JOIN study_recommendations r ON r.id = t.recommendation_id AND r.status = 'active'
			  JOIN study_recommendation_recipients rr ON rr.recommendation_id = r.id AND rr.learner_id = t.learner_id
			   AND rr.state NOT IN ('removed', 'reassessed', 'retained')
			  JOIN accounts_user u ON u.id = t.learner_id
			 WHERE parent_takes(t.parent_id, 'reminder')
			   AND NOT EXISTS (SELECT 1 FROM study_support_actions later WHERE later.recommendation_id = t.recommendation_id
			                      AND later.learner_id = t.learner_id AND later.id > t.id
			                      AND (later.action = 'tried' OR (later.action = 'schedule' AND later.parent_id = t.parent_id)))
			   AND EXISTS (SELECT 1 FROM parent_portal_parentstudentlink l
			                 JOIN accounts_parentprofile pp ON pp.id = l.parent_profile_id AND pp.user_id = t.parent_id
			                 JOIN accounts_studentprofile sp ON sp.id = l.student_profile_id AND sp.user_id = t.learner_id
			                WHERE l.consent_status = 'approved')`, now, now.Add(-familyWindow), familyBatch)
		if err != nil {
			return fmt.Errorf("claim the families' times: %w", err)
		}
		type reminder struct {
			parent, learner             int64
			child, skill, prompt, title string
			minutes                     int
		}
		due, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (reminder, error) {
			var r reminder
			return r, row.Scan(&r.parent, &r.learner, &r.child, &r.skill, &r.prompt, &r.minutes, &r.title)
		})
		if err != nil {
			return fmt.Errorf("read the families' times: %w", err)
		}
		q := dbgen.New(tx)
		for _, r := range due {
			note := inbox.Note{Kind: "reminder", Title: fmt.Sprintf("Time to help %s: %s", firstName(r.child), unended(r.skill)), Link: fmt.Sprintf(familyLink, r.learner),
				Body: fmt.Sprintf("%s About %d minutes.", homeAction(r.prompt, r.minutes, r.title), r.minutes)}
			if err := inbox.Notify(ctx, q, r.parent, note); err != nil {
				return err
			}
		}
		sent = len(due)
		return nil
	})
	return sent, err
}
