package cocurricular

import (
	"context"
	"slices"

	"github.com/O-Mario88/maple-online-School/api/internal/inbox"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

const (
	noticeKind = "school"
	// Where a patron keeps their activity, and where a learner reads their own part in it.
	patronLink    = "/teach/class-spaces?tab=cocurricular"
	portfolioLink = "/learn/progress?view=portfolio"
)

// tellPatrons tells each patron named now who was not one before.
func tellPatrons(ctx context.Context, q *dbgen.Queries, v validatedActivity, before []int64) error {
	for _, patron := range v.patrons {
		if slices.Contains(before, patron) {
			continue
		}
		if err := inbox.Notify(ctx, q, patron, inbox.Note{Kind: noticeKind, Title: "You are a patron of " + v.name,
			Body: "Your school named you. Its members, meetings and records are yours to keep.", Link: patronLink}); err != nil {
			return err
		}
	}
	return nil
}

func tellLearner(ctx context.Context, q *dbgen.Queries, learner int64, title, body string) error {
	return inbox.Notify(ctx, q, learner, inbox.Note{Kind: noticeKind, Title: title, Body: body, Link: portfolioLink})
}
