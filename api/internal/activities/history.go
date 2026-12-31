package activities

import (
	"context"
	"fmt"
	"slices"
	"time"

	"github.com/O-Mario88/maple-online-School/api/internal/markassist"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// HistoryEvent is one thing that happened to a piece of work, read from the records and never written by hand:
// each hand-in, each assessment and correction, and what followed. The page writes the words.
type HistoryEvent struct {
	At time.Time `json:"at"`
	// Kind is submitted, resubmitted, second_part, suggested (Maple's marking suggestion), returned, assessed, corrected, plan_scheduled, plan_cancelled,
	// follow_up_scheduled, follow_up_cancelled, study_cancelled, study_done, follow_up_completed,
	// follow_up_assessed or follow_up_decided.
	Kind string `json:"kind"`
	// By is who did it: the learner or the teacher; "" for Maple.
	By string `json:"by"`
	// Title is what it was about: the task or resource, the reason a correction or a cancelled plan gave, or the
	// decision made.
	Title string `json:"title"`
	// Score and Max are the marks an assessment or correction gave; null where it gave none.
	Score *int32 `json:"score"`
	Max   *int32 `json:"max"`
}

// workHistory is the history of a piece of work, the first event first.
func workHistory(ctx context.Context, q *dbgen.Queries, work Attempt, learnerName string, record []AssessmentRecord, suggestion *markassist.View) ([]HistoryEvent, error) {
	out := []HistoryEvent{}
	for i, h := range work.HandedIn {
		kind := "submitted"
		if i > 0 {
			kind = "resubmitted"
		}
		out = append(out, HistoryEvent{At: h.SubmittedAt, Kind: kind, By: learnerName})
	}
	if work.SecondHandedInAt != nil {
		out = append(out, HistoryEvent{At: *work.SecondHandedInAt, Kind: "second_part", By: learnerName})
	}
	for _, a := range record {
		e := HistoryEvent{At: a.AssessedAt, Kind: a.Outcome, By: a.AssessorName, Score: a.Score, Max: a.Max}
		if a.CorrectionReason != "" {
			e.Kind, e.Title = "corrected", a.CorrectionReason
		}
		out = append(out, e)
	}
	if suggestion != nil && suggestion.Status == markassist.Ready {
		out = append(out, HistoryEvent{At: *suggestion.FinishedAt, Kind: "suggested"})
	}
	after, err := q.WorkFollowUpEvents(ctx, work.ID)
	if err != nil {
		return nil, fmt.Errorf("work follow-up events: %w", err)
	}
	for _, e := range after {
		out = append(out, HistoryEvent{At: e.At.Time, Kind: e.Kind, By: e.ByName, Title: e.Title})
	}
	slices.SortStableFunc(out, func(a, b HistoryEvent) int { return a.At.Compare(b.At) })
	return out, nil
}
