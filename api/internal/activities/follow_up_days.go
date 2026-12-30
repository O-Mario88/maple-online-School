package activities

import (
	"context"
	"fmt"
	"net/http"
	"time"

	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/learnerlink"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

const (
	followUpDaysPath = "/api/v1/learner/follow-up-days/"
	daysInWeek       = 7
)

// FollowUpDay is a day of a follow-up plan on its learner's Study Schedule.
type FollowUpDay struct {
	Date string `json:"date"`
	// Kind is video, book, exercise or squad for study to finish by the day, task for the unseen check that opens on
	// it, and retention for a second check with no task yet.
	Kind string `json:"kind"`
	// Title is "" for a check before it opens.
	Title   string `json:"title"`
	Subject string `json:"subject"`
	// Link opens the work the plan follows.
	Link string `json:"link"`
}

// weekOf is the Monday of a day's week.
func weekOf(on time.Time) time.Time {
	return on.AddDate(0, 0, -(int(on.Weekday())+daysInWeek-1)%daysInWeek)
}

func (s *store) followUpDays(ctx context.Context, learner int64, monday time.Time) ([]FollowUpDay, error) {
	sunday := monday.AddDate(0, 0, daysInWeek-1)
	rows, err := dbgen.New(s.pool).LearnerFollowUpDays(ctx, dbgen.LearnerFollowUpDaysParams{LearnerID: learner, FromDay: dayDate(&monday), ToDay: dayDate(&sunday)})
	if err != nil {
		return nil, fmt.Errorf("follow-up days: %w", err)
	}
	out := make([]FollowUpDay, 0, len(rows))
	for _, r := range rows {
		link := learnerlink.Work{Kind: r.ActivityKind, Tasks: r.HasTasks, Subject: r.SubjectKey, Activity: r.ActivityID}.Link()
		out = append(out, FollowUpDay{Date: r.OnDay.Time.Format(time.DateOnly), Kind: r.Kind, Title: r.Title, Subject: r.Subject, Link: link})
	}
	return out, nil
}

// followUpDays is GET /learner/follow-up-days/?week=: the days of the signed-in learner's follow-up plans in the week of
// that date, where their teacher put the plan on their calendar.
func (s *Service) followUpDays(w http.ResponseWriter, r *http.Request) {
	on := dayOf(time.Now())
	if text := r.URL.Query().Get("week"); text != "" {
		day, err := time.Parse(time.DateOnly, text)
		if err != nil {
			write(w, http.StatusOK, nil, bad("Give the week as a date, such as 2026-03-10."))
			return
		}
		on = day
	}
	monday := weekOf(on)
	days, err := s.store.followUpDays(r.Context(), identity.UserFrom(r.Context()).ID, monday)
	write(w, http.StatusOK, map[string]any{"week_start": monday.Format(time.DateOnly), "days": days}, err)
}
