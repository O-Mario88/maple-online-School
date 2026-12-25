package reminders

import (
	"context"
	"fmt"
	"strconv"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/inbox"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/schoolday"
)

// A study reminder (the switch on a learner's account page) arrives once a day, when the study time the
// learner chose begins on the school's clock, or within studyWindow of it if Maple was down then.
const (
	studyWindow = 3 * time.Hour
	studyLink   = "/learn/plan"
)

// studyStarts are when each study time begins, and on which days.
var studyStarts = []struct {
	key      string
	hour     int
	minute   int
	weekdays bool
	weekends bool
}{
	{"before_school", 6, 0, true, false},
	{"after_school", 16, 30, true, false},
	{"evening", 19, 0, true, true},
	{"weekends", 9, 0, false, true},
}

// dueStudyTimes are the study times whose reminder is due at now.
func dueStudyTimes(now time.Time) []string {
	local := now.In(schoolday.Zone)
	weekend := local.Weekday() == time.Saturday || local.Weekday() == time.Sunday
	var due []string
	for _, s := range studyStarts {
		if (weekend && !s.weekends) || (!weekend && !s.weekdays) {
			continue
		}
		start := time.Date(local.Year(), local.Month(), local.Day(), s.hour, s.minute, 0, 0, schoolday.Zone)
		if !local.Before(start) && local.Before(start.Add(studyWindow)) {
			due = append(due, s.key)
		}
	}
	return due
}

// DeliverStudy sends the study reminders due at now, each learner's once a day, and says how many went out.
func (s *PostgresStore) DeliverStudy(ctx context.Context, now time.Time) (int, error) {
	due := dueStudyTimes(now)
	if len(due) == 0 {
		return 0, nil
	}
	local := now.In(schoolday.Zone)
	day := pgtype.Date{Time: time.Date(local.Year(), local.Month(), local.Day(), 0, 0, 0, 0, time.UTC), Valid: true}
	sent := 0
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := s.q.WithTx(tx)
		learners, err := q.ClaimStudyReminders(ctx, dbgen.ClaimStudyRemindersParams{Day: day, StudyTimes: due})
		if err != nil {
			return fmt.Errorf("claim study reminders: %w", err)
		}
		for _, l := range learners {
			note := inbox.Note{Kind: "study_reminder", Title: "Time to study",
				Body: "Your goal today is " + strconv.Itoa(int(l.DailyGoalMinutes)) + " minutes. Pick up where you left off.", Link: studyLink}
			if err := inbox.Notify(ctx, q, l.AccountID, note); err != nil {
				return err
			}
		}
		sent = len(learners)
		return nil
	})
	return sent, err
}
