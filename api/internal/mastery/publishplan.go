package mastery

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strconv"
	"strings"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/messages"
	"github.com/O-Mario88/maple-online-School/api/internal/support"
)

// privateNote is a plan only its teacher reads, so nothing of it goes home.
const privateNote = "teacher_private"

// newPlan is a teacher's plan of support for one learner.
type newPlan struct {
	Learner                                 int64
	Subject, Topic, Skill, Title, Objective string
	Activities                              []string
	Baseline                                *float64
	Visibility, TeacherNote, ParentSummary  string
}

// publishedPlan is what publishing a plan did: the study it put in the learner's plan, or why there was none, and
// whether a parent was written to.
type publishedPlan struct {
	id            int64
	study, notSet string
	parentTold    bool
}

// publishPlan keeps the plan and carries it out: the learner gets what Maple holds on the topic in their study plan, and
// their parents the summary as a message. Both stand or fall with the plan.
func (h *Handler) publishPlan(ctx context.Context, actor identity.User, p newPlan) (publishedPlan, error) {
	out := publishedPlan{id: 1}
	if h.pool == nil {
		return out, nil
	}
	activities, err := json.Marshal(append([]string{}, p.Activities...))
	if err != nil {
		return out, fmt.Errorf("the plan's activities: %w", err)
	}
	teacher := int64(0)
	if strings.EqualFold(strings.TrimSpace(actor.Role), "teacher") {
		teacher = actor.ID
	}
	class, err := h.learnerClass(ctx, p.Learner, teacher)
	if err != nil && !errors.Is(err, errNoClass) {
		return out, err
	}
	err = pgx.BeginFunc(ctx, h.pool, func(tx pgx.Tx) error {
		if err := tx.QueryRow(ctx, `
			INSERT INTO learning_interventions (
				created_by, learner_id, subject_key, topic_id, skill_code, title, objective,
				support_activities_json, status, baseline_mastery_pct, activities_total,
				note_visibility, teacher_note, parent_summary, institution_id
			) VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, 'assigned', $9, GREATEST(1, $10), $11, $12, $13,
				(SELECT institution_id FROM classes_class WHERE id = $14))
			RETURNING id`, actor.ID, p.Learner, p.Subject, p.Topic, p.Skill, p.Title, p.Objective, string(activities), p.Baseline,
			len(p.Activities), p.Visibility, p.TeacherNote, p.ParentSummary, class.ID).Scan(&out.id); err != nil {
			return fmt.Errorf("keep the plan: %w", err)
		}
		if teacher == 0 || class.ID == 0 {
			out.notSet = "Only a teacher of the learner's class can set them study."
		} else if err := out.setStudy(ctx, tx, actor, class.ID, p); err != nil {
			return err
		}
		if p.ParentSummary == "" || p.Visibility == privateNote {
			return nil
		}
		err := messages.WriteHome(ctx, tx, actor, p.Learner, p.Title, p.ParentSummary)
		if errors.Is(err, messages.ErrNoParent) || errors.Is(err, messages.ErrNotFound) {
			return nil
		}
		out.parentTold = err == nil
		return err
	})
	return out, err
}

func (o *publishedPlan) setStudy(ctx context.Context, tx pgx.Tx, actor identity.User, class int64, p newPlan) error {
	topic, _ := strconv.ParseInt(p.Topic, 10, 64) // no topic named: the learner's own weakest
	sent, err := support.SetPack(ctx, tx, support.Pack{Teacher: actor, Class: class, Topic: topic, Video: true, Questions: true, Required: true}, []int64{p.Learner})
	if err != nil {
		return err
	}
	if len(sent[0].Titles) > 0 {
		o.study = sent[0].Summary()
		return nil
	}
	o.notSet = sent[0].Reason
	return nil
}
