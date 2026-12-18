package tutoring

import (
	"context"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

// openTutor is a tutor whose storefront publishes tutoring hours of 9 AM to noon every day, with a 50-minute 1:1 at
// 25,000 and a 60-minute group class of up to 6 at 12,000.
func openTutor(t *testing.T, w *testkit.World) int64 {
	t.Helper()
	ctx := context.Background()
	tutor := w.Person("teacher", "", 0)
	if _, err := w.Pool.Exec(ctx, `INSERT INTO tutor_profiles (user_id, subject, price_minor, currency, session_minutes, meeting_link,
		available, group_price_minor, group_minutes, group_seats) VALUES ($1, 'Mathematics', 25000, 'UGX', 50, $2, true, 12000, 60, 6)`,
		tutor, room); err != nil {
		t.Fatal(err)
	}
	days := make([]string, 0, 7)
	for _, d := range []string{"Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"} {
		days = append(days, `{"day":"`+d+`","start":"9:00 AM","end":"12:00 PM","available":true}`)
	}
	if _, err := w.Pool.Exec(ctx, `INSERT INTO teacher_storefronts (user_id, handle, title, editor_config)
		VALUES ($1::bigint, 'times-' || $1::bigint::text, 'Teacher', jsonb_build_object('tutoring_hours', $2::jsonb))`,
		tutor, "["+strings.Join(days, ",")+"]"); err != nil {
		t.Fatal(err)
	}
	return tutor
}

func bookTime(w *testkit.World, learner, tutor int64, mode string, at time.Time, key string) (int, map[string]any) {
	body := map[string]any{"tutor": tutor, "mode": mode, "starts_at": at.UTC().Format(time.RFC3339), "method": "mtn_momo", "phone": "+256772000111"}
	return w.CallWithHeaders(learner, http.MethodPost, "/api/v1/tutoring/times/", body, map[string]string{"Idempotency-Key": key})
}

// The times a teacher's page offers come from the tutoring hours they publish: on the hour, while a session still
// fits. A 1:1 takes its hour; a group class keeps its hour open until its seats are gone. A learner books one and
// pays by mobile money; once the payment is approved the session is booked and the teacher and learner are told.
func TestALearnerBooksAnOpenTimeFromTheTeachersHours(t *testing.T) {
	w, _, store := newPaidWorld(t)
	ctx := context.Background()
	tutor := openTutor(t, w)
	learner := w.Person("student", "", 0)
	other := w.Person("student", "", 0)

	now := time.Now().In(kampala)
	tomorrow := time.Date(now.Year(), now.Month(), now.Day()+1, 0, 0, 0, 0, kampala)
	at := func(hour int) time.Time { return tomorrow.Add(time.Duration(hour) * time.Hour) }

	days, err := OpenDays(ctx, w.Pool, tutor, now, 5)
	if err != nil {
		t.Fatal(err)
	}
	if len(days) != 5 || days[0].Date != tomorrow.Format(time.DateOnly) || days[0].Day != tomorrow.Format("Mon") ||
		days[0].Label != tomorrow.Format("Jan 2") {
		t.Fatalf("five days from tomorrow: %+v", days)
	}
	times := days[0].Times
	if len(times) != 3 || times[0].Time != "9:00 AM" || times[2].Time != "11:00 AM" || !times[0].One || times[0].GroupSeatsLeft != 6 ||
		!times[0].StartsAt.Equal(at(9)) {
		t.Fatalf("9, 10 and 11 AM, each open for a 1:1 or six group seats: %+v", times)
	}

	code, one := bookTime(w, learner, tutor, "one", at(9), "t1")
	if code != http.StatusAccepted || one["status"] != "awaiting_payment" || one["price_minor"] != float64(25000) || one["minutes"] != float64(50) {
		t.Fatalf("a 1:1 at 9 waits for its payment: %d %v", code, one)
	}
	if code, again := bookTime(w, learner, tutor, "one", at(9), "t1"); code != http.StatusOK || again["id"] != one["id"] {
		t.Errorf("the same tap again is the same booking: %d %v", code, again)
	}
	if code, g := bookTime(w, learner, tutor, "group", at(10), "t2"); code != http.StatusAccepted || g["price_minor"] != float64(12000) || g["minutes"] != float64(60) {
		t.Fatalf("a group seat at 10: %d %v", code, g)
	}
	days, _ = OpenDays(ctx, w.Pool, tutor, now, 5)
	if got := days[0].Times; got[0].One || got[0].GroupSeatsLeft != 0 || got[1].One || got[1].GroupSeatsLeft != 5 || !got[2].One {
		t.Errorf("9 is taken by the 1:1; 10 has five group seats left and no 1:1: %+v", got)
	}

	for name, c := range map[string]struct {
		mode string
		at   time.Time
		want int
	}{
		"a 1:1 at a taken hour":        {"one", at(9), http.StatusConflict},
		"a group seat at a 1:1's hour": {"group", at(9), http.StatusConflict},
		"a 1:1 in a group's hour":      {"one", at(10), http.StatusConflict},
		"outside the teacher's hours":  {"one", at(13), http.StatusConflict},
		"an hour that has passed":      {"one", now.Add(-time.Hour).Truncate(time.Hour), http.StatusConflict},
		"an unknown kind of session":   {"workshop", at(11), http.StatusBadRequest},
	} {
		if code, res := bookTime(w, other, tutor, c.mode, c.at, "x-"+name); code != c.want {
			t.Errorf("%s: want %d, got %d %v", name, c.want, code, res)
		}
	}
	if code, _ := bookTime(w, other, tutor, "group", at(10), "t3"); code != http.StatusAccepted {
		t.Errorf("another learner takes a group seat at 10: %d", code)
	}

	if err := store.Confirm(ctx, "sandbox", reference(t, w, one["id"]), true, 25000, "UGX", ""); err != nil {
		t.Fatal(err)
	}
	_, mine := w.Call(learner, http.MethodGet, "/api/v1/tutoring/bookings/", nil)
	var paid map[string]any
	for _, x := range mine["results"].([]any) {
		if b := x.(map[string]any); b["id"] == one["id"] {
			paid = b
		}
	}
	if paid == nil || paid["status"] != "booked" || paid["starts_at"] == nil {
		t.Errorf("paid, the 1:1 is booked at its time: %v", paid)
	}
	if w.Notes(tutor, "tutoring") != 1 || w.Notes(learner, "tutoring") != 1 {
		t.Errorf("the teacher and the learner are told: %d %d", w.Notes(tutor, "tutoring"), w.Notes(learner, "tutoring"))
	}
}
