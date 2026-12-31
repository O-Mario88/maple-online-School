package mastery

import (
	"context"
	"fmt"
	"log/slog"
	"strconv"

	"github.com/O-Mario88/maple-online-School/api/internal/learnerview"
	"github.com/O-Mario88/maple-online-School/api/internal/nextsteps"
)

// recommend puts the learner's one list of next steps on their Skill Tree. The engine's own suggestions named things
// that may not exist ("watch the worked-example video") and knew nothing of what a teacher had set (audit of 24
// December 2026, F-34); what it knows of gaps stays. A list that can't be read leaves the tree without one.
func (h *Handler) recommend(ctx context.Context, v learnerview.View, out map[string]any) {
	out["recommendations"], out["weekly_priorities"] = []any{}, []any{}
	if h.steps == nil {
		return
	}
	steps, err := h.steps(ctx, v)
	if err != nil {
		slog.ErrorContext(ctx, "mastery: next steps", "learner", v.Learner.ID, "err", err)
		return
	}
	recs := make([]any, len(steps))
	for i, s := range steps {
		recs[i] = recommendation(i+1, s)
	}
	out["recommendations"] = recs
}

// recommendation is a step as the Skill Tree's design draws it.
func recommendation(priority int, s nextsteps.Step) map[string]any {
	subject := fmt.Sprintf("subject-%d", s.SubjectID)
	rec := map[string]any{
		"rec_id": s.ID(), "skill_id": fmt.Sprintf("skill-%s-t%d", subject, s.TopicID), "subject_key": subject, "subject_name": s.Subject,
		"topic_id": strconv.FormatInt(s.TopicID, 10), "topic_name": s.Topic, "priority": priority,
		"title": s.Title, "link": s.Link, "why": s.Why, "evidence_summary": s.Skill(), "steps": []string{s.Title},
		"how_to_demonstrate_improvement": "The next marked work on this shows it.",
		"primary_action":                 primaryAction(s.Kind), "estimated_minutes": s.Minutes,
	}
	if s.OutcomeID != 0 {
		rec["outcome_id"] = s.OutcomeID
	}
	return rec
}

// primaryAction is the kind of thing a step opens, in the Skill Tree's words.
func primaryAction(kind string) string {
	switch kind {
	case "exercise", "assignment", "past_paper", "practical":
		return kind
	case "video", "lesson", "recording", "live_session":
		return "video"
	case "integration", "project", "activity":
		return "practical"
	}
	return "notes"
}
