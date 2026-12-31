package account

import (
	"context"
	"slices"
	"strconv"
	"time"

	"github.com/O-Mario88/maple-online-School/api/internal/squadsession"
)

const (
	// sessionIcon is the calendar the squad's page draws beside a session.
	sessionIcon = "/api/v1/site/assets/learner/sq-cal-1.png"
	// pastSessions is how many of the squad's last sessions a learner can look back on.
	pastSessions = 10
)

// squadSessions is what a teacher planned for the squad as one of its learners reads it: those still to come to or to
// answer, the earliest first, and those that are over, the latest first. The call's link is in neither: it is asked for
// when the call opens. live says that there is something to do now: a call to join, or a question to answer.
func (h *Handler) squadSessions(ctx context.Context, squad, learner int64, now time.Time) (ahead, past []map[string]any, err error) {
	list, err := squadsession.Of(ctx, h.pool, squad)
	if err != nil {
		return nil, nil, err
	}
	ahead, past = []map[string]any{}, []map[string]any{}
	for _, e := range list {
		id := strconv.FormatInt(e.ID, 10)
		message := ""
		if e.Message != nil {
			message = strconv.FormatInt(*e.Message, 10)
		}
		m := map[string]any{
			"id": id, "when": e.When(), "title": e.Title, "going": e.Keys, "count": len(e.Going), "icon": sessionIcon,
			"live": e.CallOpen(now) || e.Open(now), "call": e.CallOpen(now), "way": e.Way, "status": e.Status,
			"question": e.Question, "agenda": e.Agenda, "message": message, "facilitator": e.FacilitatorKey,
			"starts_at": e.Starts.UTC(), "ends_at": e.Ends.UTC(), "respond_by": e.RespondBy.UTC(),
			"activity": e.ActivityTitle, "written_because": e.WrittenBecause, "answered": slices.Contains(e.Answered, learner),
			"reminder": squadsession.ReminderItem(e.ID), "reminded": slices.Contains(e.Reminded, learner),
			"summary": e.Summary, "unresolved": e.Unresolved, "next_action": e.NextAction,
		}
		if e.Ahead(now) {
			ahead = append(ahead, m)
		} else {
			past = append(past, m)
		}
	}
	slices.Reverse(past)
	return ahead, past[:min(len(past), pastSessions)], nil
}
