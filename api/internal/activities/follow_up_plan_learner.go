package activities

import (
	"context"
	"fmt"
	"slices"
	"strconv"
	"time"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// LearnerPlan is a scheduled follow-up plan as its learner reads it on the activity page: what to do and the
// teacher's words to them. The learning gap in the teacher's words, the intervention, the parent's guidance and the
// priority are the teacher's and are not here.
type LearnerPlan struct {
	// Message is what the teacher wrote to the learner, or "".
	Message string `json:"message"`
	// Skill is the skill the plan works on, at the level the assessment that stands gave; null where the teacher
	// named none or no outcome was assessed.
	Skill *PlanSkill        `json:"skill"`
	Items []LearnerPlanItem `json:"items"`
}

// PlanSkill is a skill with the level it was last assessed at.
type PlanSkill struct {
	Name  string `json:"name"`
	Level string `json:"level"`
}

// LearnerPlanItem is one thing to do in a learner's plan.
type LearnerPlanItem struct {
	Kind string `json:"kind"`
	// Title is "" for the unseen task until its day: the learner is told that a check is coming, not what it asks.
	Title   string `json:"title"`
	On      string `json:"on"`
	Status  string `json:"status"`
	Minutes *int32 `json:"minutes"`
	// Target is what opens it: a library item's or an exercise's id, a squad's address, or the task's activity
	// once it has opened; "" where the learner cannot open it.
	Target string `json:"target"`
	// Study is the study recommendation that set it, which the learner reports on; null for the task.
	Study *int64 `json:"study"`
}

// learnerPlan is the plan that stands for a learner's assessed work: the scheduled one, or the last one finished.
// A draft is the teacher's alone, and a cancelled plan asks nothing more of the learner.
func learnerPlan(ctx context.Context, q *dbgen.Queries, attempt int64) (*LearnerPlan, error) {
	rows, err := q.FollowUpPlans(ctx, attempt)
	if err != nil {
		return nil, fmt.Errorf("follow-up plans: %w", err)
	}
	standing := -1
	for i, p := range rows {
		if p.Status == planScheduled {
			standing = i
			break
		}
		if p.Status == planFinished && standing < 0 {
			standing = i
		}
	}
	if standing < 0 {
		return nil, nil
	}
	p := rows[standing]
	out := &LearnerPlan{Message: p.LearnerMessage}
	if out.Items, err = learnerPlanItems(ctx, q, p); err != nil {
		return nil, err
	}
	if len(out.Items) == 0 {
		return nil, nil
	}
	gap, _, err := planGap(ctx, q, attempt)
	if err != nil {
		return nil, err
	}
	if p.Subtopic != "" && gap.Outcome != nil {
		out.Skill = &PlanSkill{Name: p.Subtopic, Level: gap.Outcome.Level}
	}
	return out, nil
}

func learnerPlanItems(ctx context.Context, q *dbgen.Queries, p dbgen.ActivityFollowUpPlan) ([]LearnerPlanItem, error) {
	study, err := q.PlanStudy(ctx, dbgen.PlanStudyParams{LearnerID: p.LearnerID, PlanID: int8Of(p.ID)})
	if err != nil {
		return nil, fmt.Errorf("plan study: %w", err)
	}
	items := []LearnerPlanItem{}
	for _, r := range study {
		it := studyItem(r)
		if it.Status == itemCancelled {
			continue
		}
		items = append(items, LearnerPlanItem{Kind: it.Kind, Title: it.Title, On: it.On, Status: it.Status, Minutes: it.Minutes,
			Target: r.Target, Study: &r.ID})
	}
	tasks, err := q.PlanFollowUps(ctx, int8Of(p.ID))
	if err != nil {
		return nil, fmt.Errorf("plan follow-ups: %w", err)
	}
	for _, f := range tasks {
		it := taskItem(f)
		if it.Status == itemCancelled {
			continue
		}
		mine := LearnerPlanItem{Kind: it.Kind, On: it.On, Status: it.Status, Minutes: it.Minutes}
		if f.Opened {
			mine.Title, mine.Target = f.Title, strconv.FormatInt(f.ActivityID, 10)
		}
		items = append(items, mine)
	}
	// A second check whose task is still to be chosen is a day to keep in mind, until it comes.
	if on := dateText(p.RetentionOn); on != nil && !p.RetentionOn.Time.Before(dayOf(time.Now())) &&
		!slices.ContainsFunc(tasks, func(f dbgen.PlanFollowUpsRow) bool { return f.Purpose == PurposeRetention }) {
		items = append(items, LearnerPlanItem{Kind: retentionRef, On: *on, Status: itemScheduled})
	}
	return items, nil
}
