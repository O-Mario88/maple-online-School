package activities

import (
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

func TestCheckFollowUpSettlesTheWindow(t *testing.T) {
	handedIn := time.Date(2026, 10, 1, 9, 0, 0, 0, time.UTC)
	at := func(days int) *time.Time {
		v := handedIn.Add(time.Duration(days) * day)
		return &v
	}
	soon := handedIn.Add(2 * day) // the teacher schedules it two days after the hand-in

	out, err := CheckFollowUp(FollowUpInput{ActivityID: 7}, handedIn, soon)
	if err != nil {
		t.Fatal(err)
	}
	if out.Purpose != PurposeTransfer || !out.OpensAt.Equal(*at(14)) || !out.DueAt.Equal(*at(21)) {
		t.Errorf("Maple's window = %s, %v to %v, want transfer on day 14 for a week", out.Purpose, out.OpensAt, out.DueAt)
	}
	// Scheduled long after the hand-in, it opens at once.
	late := handedIn.Add(30 * day)
	if out, err = CheckFollowUp(FollowUpInput{ActivityID: 7}, handedIn, late); err != nil || !out.OpensAt.Equal(late) || !out.DueAt.Equal(late.Add(7*day)) {
		t.Errorf("scheduled on day 30 = %v to %v, %v", out.OpensAt, out.DueAt, err)
	}
	if out, err = CheckFollowUp(FollowUpInput{ActivityID: 7, OpensAt: at(10), DueAt: at(12)}, handedIn, soon); err != nil || !out.OpensAt.Equal(*at(10)) || !out.DueAt.Equal(*at(12)) {
		t.Errorf("the teacher's own window = %v to %v, %v", out.OpensAt, out.DueAt, err)
	}

	for want, in := range map[string]FollowUpInput{
		"Choose the follow-up task.":                                {},
		"Choose what the follow-up is for":                          {ActivityID: 7, Purpose: "retest"},
		"A follow-up opens at least 7 days after":                   {ActivityID: 7, OpensAt: at(6)},
		"A follow-up opens within 60 days":                          {ActivityID: 7, OpensAt: at(61)},
		"A follow-up stays open for between 1 and 14 days.":         {ActivityID: 7, OpensAt: at(14), DueAt: at(29)},
		"A follow-up stays open for between 1 and 14 days. (short)": {ActivityID: 7, OpensAt: at(14), DueAt: at(14)},
	} {
		want = strings.TrimSuffix(want, " (short)")
		if msg := badMessage(t, followUpRefusal(CheckFollowUp(in, handedIn, soon))); !strings.HasPrefix(msg, want) {
			t.Errorf("got %q, want %q", msg, want)
		}
	}
	if msg := badMessage(t, followUpRefusal(CheckFollowUp(FollowUpInput{ActivityID: 7, OpensAt: at(10), DueAt: at(12)}, handedIn, handedIn.Add(13*day)))); msg != "That window has already closed." {
		t.Errorf("a window in the past: %q", msg)
	}
}

func followUpRefusal(_ FollowUpInput, err error) error { return err }

func TestAScheduledFollowUpReadsAsOpenInsideItsWindowAndMissedAfterIt(t *testing.T) {
	for _, c := range []struct {
		stored          string
		opened, pastDue bool
		want            string
	}{
		{"scheduled", false, false, "scheduled"},
		{"scheduled", true, false, "open"},
		{"scheduled", true, true, "missed"},
		{"completed", true, true, "completed"},
		{"completed_late", true, true, "completed_late"},
		{"cancelled", true, false, "cancelled"},
	} {
		if got := followUpStatus(c.stored, c.opened, c.pastDue); got != c.want {
			t.Errorf("%s, opened %v, past due %v reads %q, want %q", c.stored, c.opened, c.pastDue, got, c.want)
		}
	}
}

// A follow-up's result is its own line: the task's level on each outcome both pieces of work assessed, beside the
// first work's. An outcome only one of them assessed is left out.
func TestAFollowUpsResultSetsEachSharedOutcomeBesideTheFirstWork(t *testing.T) {
	when := pgtype.Timestamptz{Time: time.Date(2026, 10, 20, 8, 0, 0, 0, time.UTC), Valid: true}
	level := func(outcome int64, l int32) dbgen.FollowUpLevelsRow {
		return dbgen.FollowUpLevelsRow{CompetencyID: outcome, Description: "Outcome", AssessedAt: when, Level: l}
	}
	got := followUpResult([]dbgen.FollowUpLevelsRow{level(1, 3), level(2, 1), level(4, 2)}, []dbgen.FollowUpLevelsRow{level(1, 2), level(2, 2), level(3, 3)})
	if got == nil || !got.AssessedAt.Equal(when.Time) || len(got.Outcomes) != 2 ||
		got.Outcomes[0] != (FollowUpOutcome{CompetencyID: 1, Description: "Outcome", Level: "demonstrating", FirstLevel: "developing"}) ||
		got.Outcomes[1] != (FollowUpOutcome{CompetencyID: 2, Description: "Outcome", Level: "further_practice", FirstLevel: "developing"}) {
		t.Errorf("the result = %+v", got)
	}
	if got := followUpResult(nil, []dbgen.FollowUpLevelsRow{level(1, 2)}); got != nil {
		t.Errorf("a task not assessed on any outcome has a result: %+v", got)
	}
}
