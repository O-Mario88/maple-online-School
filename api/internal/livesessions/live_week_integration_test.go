package livesessions

import (
	"context"
	"net/http"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

// openSessions makes n live sessions the learner can join right now, each in its own class with its
// own teacher so they may all be open at once.
func (w world) openSessions(t *testing.T, n int) []int64 {
	t.Helper()
	ids := make([]int64, n)
	start := time.Now().Add(10 * time.Minute).UTC().Format(time.RFC3339)
	for i := range ids {
		teacher := w.w.Person("teacher", "subject_teacher", w.school)
		class := w.w.Class(w.school, teacher)
		w.w.Enrol(class, w.student)
		lesson := w.lessonAt(t, "published", class, time.Now().Add(time.Hour))
		code, body := w.w.Call(teacher, http.MethodPost, sessionsURL, map[string]any{
			"lesson": lesson, "meeting_link": meet, "scheduled_start": start, "duration_minutes": 60,
		})
		if code != http.StatusCreated {
			t.Fatalf("create session: %d %v", code, body)
		}
		ids[i] = testkit.ID(body)
	}
	return ids
}

// standing puts the learner's own plan, or their school's, at a tier ("" = no plan) after the free month.
func (w world) standing(t *testing.T, school bool, tier string) {
	t.Helper()
	q := dbgen.New(w.w.Pool)
	trial := pgtype.Date{Time: time.Now().AddDate(0, -2, 0), Valid: true}
	var paid pgtype.Date
	var level pgtype.Text
	if tier != "" {
		paid = pgtype.Date{Time: time.Now().AddDate(0, 1, 0), Valid: true}
		level = pgtype.Text{String: tier, Valid: true}
	}
	var err error
	if school {
		err = q.UpsertSchoolSubscription(t.Context(), dbgen.UpsertSchoolSubscriptionParams{
			SchoolID: pgtype.Int8{Int64: w.school, Valid: true}, TrialStart: trial, PaidUntil: paid, Tier: level,
		})
	} else {
		err = q.UpsertPersonSubscription(t.Context(), dbgen.UpsertPersonSubscriptionParams{
			Payer: "learner", UserID: pgtype.Int8{Int64: w.student, Valid: true}, TrialStart: trial, PaidUntil: paid, Tier: level,
		})
	}
	if err != nil {
		t.Fatalf("set standing: %v", err)
	}
}

// After the free month, a learner whose plan (their own or their school's) has no live classes joins
// two a week, Monday to Sunday in Kampala; joining the same class again doesn't use another. A plan
// with live classes (Pro and above) opens them all, and so does the free month.
func TestALearnerWithoutLiveClassesInTheirPlanJoinsTwoAWeek(t *testing.T) {
	w := newWorld(t)
	// Registered after testkit's cleanup, so it runs first and the people and school can go.
	t.Cleanup(func() {
		_, _ = w.w.Pool.Exec(context.Background(), `DELETE FROM access_subscriptions WHERE user_id = $1 OR school_id = $2`, w.student, w.school)
	})
	open := w.openSessions(t, 4)
	join := func(id int64) (int, map[string]any) {
		return w.w.Call(w.student, http.MethodPost, sessionsURL+itoa(id)+"/join/", nil)
	}

	for _, id := range open {
		if code, res := join(id); code != http.StatusOK {
			t.Fatalf("in the free month every live class opens: %d %v", code, res)
		}
	}

	w.standing(t, false, "")
	w.standing(t, true, "")
	for _, id := range open[:2] {
		if code, res := join(id); code != http.StatusOK {
			t.Fatalf("after the free month two live classes a week still open: %d %v", code, res)
		}
	}
	if code, res := join(open[0]); code != http.StatusOK {
		t.Errorf("joining the same class again uses no more of the week: %d %v", code, res)
	}
	code, res := join(open[2])
	if code != http.StatusForbidden || res["code"] != "live_limit" {
		t.Fatalf("a third class in the week is refused: want 403 live_limit, got %d %v", code, res)
	}

	w.standing(t, false, "basic")
	if code, res := join(open[2]); code != http.StatusForbidden {
		t.Errorf("Basic has no live classes beyond the free two: want 403, got %d %v", code, res)
	}
	w.standing(t, false, "pro")
	if code, res := join(open[2]); code != http.StatusOK {
		t.Errorf("Pro opens every live class: %d %v", code, res)
	}
	w.standing(t, false, "")
	w.standing(t, true, "premium")
	if code, res := join(open[3]); code != http.StatusOK {
		t.Errorf("a school plan with live classes opens them for its learners: %d %v", code, res)
	}
}
