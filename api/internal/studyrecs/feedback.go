package studyrecs

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"slices"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/inbox"
	"github.com/O-Mario88/maple-online-School/api/internal/outcomemarks"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

const (
	maxEventKey = 100
	maxNote     = 1000
	teacherLink = "/teach/learners?show=interventions"
)

// Event is what a learner did or said about a recommendation. Never a grade.
type Event struct {
	EventID string `json:"event_id"`
	Kind    string `json:"kind"`
	Note    string `json:"note"`
}

// doneStates are the ones a learner has finished their part of.
var doneStates = []string{"attempted", "awaiting_marking", "reassessed", "retained", "removed"}

// stateAfter is the recipient's state after an event: opening starts it, finishing waits for marking (only
// marked work moves mastery), a barrier blocks it until the teacher answers. A barrier met after the study was
// done is still told to the teacher, and what the learner has done stays done.
func stateAfter(current, kind string) string {
	switch {
	case slices.Contains(tellTeacher, kind) && !slices.Contains(doneStates, current):
		return "blocked"
	case kind == "finished" && slices.Contains([]string{"assigned", "started", "blocked"}, current):
		return "awaiting_marking"
	case (kind == "opened" || kind == "resumed") && current == "assigned":
		return "started"
	}
	return current
}

// Record stores the learner's event once (a replay with the same id is a no-op) and, for a barrier, tells the
// teacher privately.
func (s *Store) Record(ctx context.Context, learner int64, learnerName string, id int64, e Event) (bool, error) {
	e.EventID, e.Note = strings.TrimSpace(e.EventID), strings.TrimSpace(e.Note)
	if e.EventID == "" || len(e.EventID) > maxEventKey {
		return false, inputError("Send an event id.")
	}
	if !slices.Contains(eventKinds, e.Kind) {
		return false, inputError("That isn't one of the feedback choices.")
	}
	if len(e.Note) > maxNote {
		return false, inputError("The note is too long.")
	}
	detail, err := json.Marshal(map[string]string{"note": e.Note})
	if err != nil {
		return false, fmt.Errorf("detail: %w", err)
	}
	stored := false
	err = pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		var state, skill string
		var marked bool
		var author int64
		err := tx.QueryRow(ctx, `SELECT rr.state, r.skill, r.author_id,
		           r.resource_kind = 'exercise' OR (r.resource_kind = 'past_paper' AND COALESCE(r.segment ->> 'section', '') = '') FROM study_recommendation_recipients rr
			JOIN study_recommendations r ON r.id = rr.recommendation_id
			WHERE rr.recommendation_id = $1 AND rr.learner_id = $2 AND r.status = 'active' AND rr.state <> 'removed'
			FOR UPDATE OF rr`, id, learner).Scan(&state, &skill, &author, &marked)
		if errors.Is(err, pgx.ErrNoRows) {
			return errNotFound
		}
		if err != nil {
			return fmt.Errorf("recipient: %w", err)
		}
		tag, err := tx.Exec(ctx, `INSERT INTO study_recommendation_events (recommendation_id, learner_id, event_key, kind, detail)
			VALUES ($1, $2, $3, $4, $5) ON CONFLICT (learner_id, event_key) DO NOTHING`, id, learner, e.EventID, e.Kind, detail)
		if err != nil {
			return fmt.Errorf("event: %w", err)
		}
		if tag.RowsAffected() == 0 {
			return nil
		}
		stored = true
		did := e.Kind
		if did == "finished" && marked {
			// Maple marks exercises and papers, so it knows whether one was tried.
			did = "opened"
		}
		reason := ""
		if slices.Contains(tellTeacher, e.Kind) {
			reason = e.Kind
		}
		if _, err := tx.Exec(ctx, `UPDATE study_recommendation_recipients SET state = $3::text, updated_at = now(),
			blocked_reason = CASE WHEN $4 = '' OR $3::text <> 'blocked' THEN blocked_reason ELSE $4 END
			WHERE recommendation_id = $1 AND learner_id = $2`, id, learner, stateAfter(state, did), reason); err != nil {
			return fmt.Errorf("state: %w", err)
		}
		if reason == "" {
			return nil
		}
		body := fmt.Sprintf("%s: %s on %s.", learnerName, barrierText[e.Kind], unended(skill))
		if e.Note != "" {
			body += " \u201c" + e.Note + "\u201d"
		}
		return inbox.Notify(ctx, dbgen.New(tx), author, inbox.Note{Kind: noteKind, Title: "A learner needs help with your study task", Body: body, Link: teacherLink})
	})
	return stored, err
}

var barrierText = map[string]string{
	"ask_teacher":       "asked you for help",
	"broken_link":       "reported that the link doesn't work",
	"no_data_or_device": "has no data or device for it",
}

// Support is what a parent sees for their child: the objective, the practical home action, the time, the due
// date and the teachers, and nothing about other learners. What was set at one time on the same thing shares a set_together,
// and an action says whether this parent took it.
func (s *Store) Support(ctx context.Context, parent, learner int64) ([]map[string]any, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT r.id, r.subject, r.skill, r.goal, r.criterion, r.resource_kind, r.resource_title, r.effort_minutes,
		       COALESCE(to_char(r.due_on, 'YYYY-MM-DD'), ''), r.required, r.parent_prompt, r.fallback, rr.state, u.full_name, COALESCE(c.description, ''),
		       COALESCE(t.name, ''), COALESCE(to_char(r.review_on, 'YYYY-MM-DD'), ''), round(`+outcomemarks.PercentOn("first")+`)::int, `+setTogether+`,
		       COALESCE((SELECT jsonb_agg(jsonb_build_object('action', a.action, 'mine', a.parent_id = $2, 'at', a.created_at, 'scheduled_for', a.scheduled_for) ORDER BY a.id)
		                 FROM study_support_actions a WHERE a.recommendation_id = r.id AND a.learner_id = rr.learner_id), '[]'::jsonb)
		FROM study_recommendation_recipients rr
		JOIN study_recommendations r ON r.id = rr.recommendation_id
		JOIN accounts_user u ON u.id = r.author_id
		LEFT JOIN curriculum_topiccompetency c ON c.id = r.competency_id LEFT JOIN curriculum_topic t ON t.id = c.topic_id
		LEFT JOIN competency_evidence first ON first.id = rr.evidence_id
		WHERE rr.learner_id = $1 AND r.status = 'active' AND rr.state NOT IN ('removed', 'reassessed', 'retained')
		ORDER BY r.required DESC, r.due_on NULLS LAST, r.id`, learner, parent)
	if err != nil {
		return nil, fmt.Errorf("support: %w", err)
	}
	defer rows.Close()
	out := []map[string]any{}
	for rows.Next() {
		var id int64
		var effort int
		var subject, skill, goal, criterion, kind, title, due, prompt, fallback, state, teacher, outcome, topic, review, together string
		var before *int
		var required bool
		var done json.RawMessage
		if err := rows.Scan(&id, &subject, &skill, &goal, &criterion, &kind, &title, &effort, &due, &required, &prompt, &fallback,
			&state, &teacher, &outcome, &topic, &review, &before, &together, &done); err != nil {
			return nil, fmt.Errorf("support row: %w", err)
		}
		out = append(out, map[string]any{"id": id, "subject": subject, "skill": skill, "outcome": outcome, "objective": goal,
			"done_when": criterion, "resource_kind": kind, "resource_title": title, "effort_minutes": effort, "due_on": due, "required": required,
			"home_action": homeAction(prompt, effort, title), "parent_prompt": prompt, "topic": topic, "review_on": review, "before_percent": before, "set_together": together, "fallback": fallback, "state": state, "teacher": teacher, "actions": done,
			"choices": parentActions})
	}
	return out, rows.Err()
}

// SupportAction is a parent's help with one of their child's recommendations.
type SupportAction struct {
	Note         string `json:"note"`
	ScheduledFor string `json:"scheduled_for"`
}

// Act stores the parent's action, for everything set together where it is that they have seen it or helped with it, and
// once however often they say so. It never changes the learner's progress; the teacher is told of help given, once, and
// of a request for help or another format. A chosen time is one the parent is reminded at.
func (s *Store) Act(ctx context.Context, parent int64, parentName string, learner, id int64, action string, a SupportAction) error {
	if !slices.Contains(parentActions, action) {
		return inputError("Choose seen, schedule, tried, other format or request help.")
	}
	a.Note = strings.TrimSpace(a.Note)
	if len(a.Note) > maxNote {
		return inputError("The note is too long.")
	}
	var when any
	if a.ScheduledFor != "" {
		t, err := time.Parse(time.RFC3339, a.ScheduledFor)
		if err != nil {
			return inputError("Give the time as an ISO date and time.")
		}
		if !t.After(time.Now()) {
			return inputError("Choose a time that is still to come.")
		}
		when = t
	}
	if action == "schedule" && when == nil {
		return inputError("Choose a time.")
	}
	return pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		var author int64
		var skill, child string
		var again bool
		err := tx.QueryRow(ctx, `SELECT r.author_id, r.skill, u.full_name,
			  EXISTS (SELECT 1 FROM study_support_actions a WHERE a.recommendation_id = r.id AND a.learner_id = rr.learner_id AND a.parent_id = $3 AND a.action = $4)
			FROM study_recommendation_recipients rr
			JOIN study_recommendations r ON r.id = rr.recommendation_id JOIN accounts_user u ON u.id = rr.learner_id
			WHERE rr.recommendation_id = $1 AND rr.learner_id = $2 AND r.status = 'active' AND rr.state <> 'removed'`,
			id, learner, parent, action).Scan(&author, &skill, &child, &again)
		if errors.Is(err, pgx.ErrNoRows) {
			return errNotFound
		}
		if err != nil {
			return fmt.Errorf("recommendation: %w", err)
		}
		if _, err := tx.Exec(ctx, `INSERT INTO study_support_actions (recommendation_id, learner_id, parent_id, action, note, scheduled_for)
			SELECT r.id, $2, $3::bigint, $4::text, $5::text, $6::timestamptz FROM study_recommendations r JOIN study_recommendation_recipients rr ON rr.recommendation_id = r.id AND rr.learner_id = $2
			WHERE CASE WHEN $4::text NOT IN ('seen', 'tried') THEN r.id = $1 ELSE r.status = 'active' AND rr.state <> 'removed'
			      AND `+setTogether+` = (SELECT `+setTogether+` FROM study_recommendations r WHERE r.id = $1)
			      AND NOT EXISTS (SELECT 1 FROM study_support_actions b WHERE b.recommendation_id = r.id AND b.learner_id = $2 AND b.parent_id = $3 AND b.action = $4) END`,
			id, learner, parent, action, a.Note, when); err != nil {
			return fmt.Errorf("support action: %w", err)
		}
		note := toldOf(action, again, parentName, child, skill, a.Note)
		if note == nil {
			return nil
		}
		return inbox.Notify(ctx, dbgen.New(tx), author, *note)
	})
}
