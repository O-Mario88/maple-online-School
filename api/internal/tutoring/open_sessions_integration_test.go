package tutoring

import (
	"context"
	"net/http"
	"strconv"
	"testing"
	"time"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

// offeredTo is the open sessions of these tutors the learner may enrol in, by title, in the order they are given.
func offeredTo(t *testing.T, w *testkit.World, learner int64, tutors ...int64) []map[string]any {
	t.Helper()
	code, page := w.Call(learner, http.MethodGet, "/api/v1/tutoring/sessions/", nil)
	if code != http.StatusOK {
		t.Fatalf("open sessions: %d %v", code, page)
	}
	ours := map[float64]bool{}
	for _, id := range tutors {
		ours[float64(id)] = true
	}
	out := []map[string]any{}
	for _, x := range page["results"].([]any) {
		if s := x.(map[string]any); ours[s["tutor"].(float64)] {
			out = append(out, s)
		}
	}
	return out
}

// Tutoring is part of the live lessons (Edwin, 21 Dec 2026): a session a teacher schedules and opens is offered on
// the learner's Live Classes page, their own teachers' first, and enrolling takes it off the offer.
func TestLearnersAreOfferedTheTutoringSessionsTeachersOpen(t *testing.T) {
	w, _, _ := newPaidWorld(t)
	ctx := context.Background()
	mine, other := openTutor(t, w), openTutor(t, w)
	learner := w.Person("student", "", 0)
	if _, err := w.Pool.Exec(ctx, `INSERT INTO tutor_bookings (learner_id, tutor_id, subject, starts_at, minutes, price_minor, currency,
		status, idempotency_key, kind) VALUES ($1, $2, 'Mathematics', now() - interval '7 days', 50, 25000, 'UGX', 'done', 'before', 'slot')`,
		learner, mine); err != nil {
		t.Fatal(err)
	}
	now := time.Now().In(kampala)
	day := func(n, hour int) time.Time {
		return time.Date(now.Year(), now.Month(), now.Day()+n, hour, 0, 0, 0, kampala)
	}
	create := func(tutor int64, title string, at time.Time, open bool, learners ...int64) {
		t.Helper()
		body := map[string]any{"title": title, "mode": "group", "starts_at": at.UTC().Format(time.RFC3339), "minutes": 60, "seats": 2,
			"price_minor": 15000, "open": open, "learners": append([]int64{}, learners...)}
		if code, res := w.Call(tutor, http.MethodPost, "/api/v1/tutoring/sessions/", body); code != http.StatusCreated {
			t.Fatalf("create %s: %d %v", title, code, res)
		}
	}
	create(other, "Someone else's clinic", day(1, 16), true)
	create(mine, "Fractions clinic", day(2, 16), true)
	create(mine, "Invited already", day(3, 16), true, learner)
	create(mine, "Closed to others", day(4, 16), false, learner)

	list := offeredTo(t, w, learner, mine, other)
	if len(list) != 2 || list[0]["title"] != "Fractions clinic" || list[0]["recommended"] != true ||
		list[1]["title"] != "Someone else's clinic" || list[1]["recommended"] != false {
		t.Fatalf("their own teacher's session first, without the ones they are already in or that are closed: %v", list)
	}
	first := list[0]
	if first["mode"] != "group" || first["seats_left"] != float64(2) || first["price_minor"] != float64(15000) || first["minutes"] != float64(60) {
		t.Errorf("what the session is: %v", first)
	}
	if _, given := first["meeting_link"]; given {
		t.Error("the room is only for learners who enrolled")
	}

	if code, b := bookTime(w, learner, mine, "group", day(2, 16), "enrol"); code != http.StatusAccepted {
		t.Fatalf("enrol: %d %v", code, b)
	}
	if list = offeredTo(t, w, learner, mine); len(list) != 0 {
		t.Errorf("once enrolled it is on their schedule, not on offer: %v", list)
	}
	stranger := w.Person("student", "", 0)
	if list = offeredTo(t, w, stranger, mine); len(list) != 2 || list[0]["seats_left"] != float64(1) || list[0]["recommended"] != false {
		t.Errorf("another learner sees the seats left: %v", list)
	}
	if code, _ := bookTime(w, stranger, mine, "group", day(2, 16), "last"); code != http.StatusAccepted {
		t.Fatalf("the last seat: %d", code)
	}
	if list = offeredTo(t, w, w.Person("student", "", 0), mine); len(list) != 1 || list[0]["title"] != "Invited already" {
		t.Errorf("a full session isn't offered: %v", list)
	}
	if code, _ := w.Call(mine, http.MethodGet, "/api/v1/tutoring/sessions/", nil); code != http.StatusForbidden {
		t.Errorf("enrolling is for learners: %d", code)
	}
}

// A session in a subject the learner studies at school is recommended too.
func TestASessionInTheLearnersSubjectIsRecommended(t *testing.T) {
	w, _, _ := newPaidWorld(t)
	ctx := context.Background()
	tutor, learner := openTutor(t, w), w.Person("student", "", 0)
	school := w.School("Subject match")
	class := w.Class(school, w.Person("teacher", "subject_teacher", school))
	w.Enrol(class, learner)
	var subject int64
	if err := w.Pool.QueryRow(ctx, `INSERT INTO institutions_institutionsubject (is_offered, institution_id, subject_id)
		SELECT true, $1, id FROM curriculum_subject WHERE name = 'Mathematics' ORDER BY id LIMIT 1 RETURNING id`, school).Scan(&subject); err != nil {
		t.Fatal(err)
	}
	// Runs before testkit's own cleanup, which removes the school the subject points at.
	t.Cleanup(func() {
		if _, err := w.Pool.Exec(ctx, `UPDATE classes_class SET institution_subject_id = NULL WHERE id = $1`, class); err != nil {
			t.Errorf("cleanup class subject: %v", err)
		}
		if _, err := w.Pool.Exec(ctx, `DELETE FROM institutions_institutionsubject WHERE id = $1`, subject); err != nil {
			t.Errorf("cleanup subject: %v", err)
		}
	})
	if _, err := w.Pool.Exec(ctx, `UPDATE classes_class SET institution_subject_id = $1 WHERE id = $2`, subject, class); err != nil {
		t.Fatal(err)
	}
	now := time.Now().In(kampala)
	if _, err := w.Pool.Exec(ctx, `INSERT INTO tutoring_sessions (tutor_id, title, kind, starts_at, minutes, seats, price_minor, open)
		VALUES ($1, 'Algebra help', 'one', $2, 45, 1, 20000, true)`, tutor, now.Add(48*time.Hour)); err != nil {
		t.Fatal(err)
	}
	recommended := func(tutors, level string) bool {
		t.Helper()
		if _, err := w.Pool.Exec(ctx, `UPDATE tutor_profiles SET subject = $1 WHERE user_id = $2`, tutors, tutor); err != nil {
			t.Fatal(err)
		}
		if _, err := w.Pool.Exec(ctx, `UPDATE classes_class SET class_level_id = $1 WHERE id = $2`, w.ClassLevelNamed(level), class); err != nil {
			t.Fatal(err)
		}
		return offeredTo(t, w, learner, tutor)[0]["recommended"] == true
	}
	for _, c := range []struct {
		subject, level string
		want           bool
	}{{"O-Level Mathematics", "S3", true}, {"A-Level Mathematics", "S3", false}, {"O-Level Mathematics", "P5", false},
		{"Physics & Mathematics", "P5", true}, {"English", "S3", false}, {"Mathematics", "S3", true}} {
		if got := recommended(c.subject, c.level); got != c.want {
			t.Errorf("a %s tutor for a %s Mathematics learner: recommended %v", c.subject, c.level, got)
		}
	}
	list := offeredTo(t, w, learner, tutor)
	if len(list) != 1 || list[0]["recommended"] != true || list[0]["mode"] != "one" || list[0]["subject"] != "Mathematics" {
		t.Fatalf("a session in their subject: %v", list)
	}
}

// The room is given once the place is paid for, and each booking says what kind of session it is.
func TestAnUnpaidPlaceDoesNotShowTheRoom(t *testing.T) {
	w, _, store := newPaidWorld(t)
	tutor, learner := openTutor(t, w), w.Person("student", "", 0)
	now := time.Now().In(kampala)
	at := time.Date(now.Year(), now.Month(), now.Day()+1, 9, 0, 0, 0, kampala)
	code, b := bookTime(w, learner, tutor, "group", at, "seat")
	if code != http.StatusAccepted || b["kind"] != "group" || b["meeting_link"] != "" {
		t.Fatalf("waiting for payment, no room yet: %d %v", code, b)
	}
	if err := store.Confirm(context.Background(), "sandbox", reference(t, w, b["id"]), true, 12000, "UGX", ""); err != nil {
		t.Fatal(err)
	}
	_, page := w.Call(learner, http.MethodGet, "/api/v1/tutoring/bookings/", nil)
	if got := page["results"].([]any)[0].(map[string]any); got["status"] != "booked" || got["meeting_link"] != room {
		t.Errorf("paid, the room is theirs: %v", got)
	}
}

// A parent's request is given a time by its tutor, and not one that clashes with a session they already have.
func TestAParentsRequestCannotBeScheduledOverAnotherSession(t *testing.T) {
	w, _, _ := newPaidWorld(t)
	ctx := context.Background()
	tutor, learner, parent := openTutor(t, w), w.Person("student", "", 0), w.Person("parent", "", 0)
	var id int64
	if err := w.Pool.QueryRow(ctx, `INSERT INTO tutor_bookings (learner_id, tutor_id, subject, minutes, price_minor, currency, status,
		idempotency_key, payer_id, kind) VALUES ($1, $2, 'Mathematics', 45, 25000, 'UGX', 'requested', 'req', $3, 'request') RETURNING id`,
		learner, tutor, parent).Scan(&id); err != nil {
		t.Fatal(err)
	}
	now := time.Now().In(kampala)
	at := time.Date(now.Year(), now.Month(), now.Day()+2, 16, 0, 0, 0, kampala)
	if _, err := w.Pool.Exec(ctx, `INSERT INTO tutoring_sessions (tutor_id, title, kind, starts_at, minutes, seats, price_minor, open)
		VALUES ($1, 'Fractions clinic', 'group', $2, 60, 4, 15000, true)`, tutor, at); err != nil {
		t.Fatal(err)
	}
	path := "/api/v1/tutoring/bookings/" + strconv.FormatInt(id, 10) + "/schedule/"
	if code, res := w.Call(tutor, http.MethodPost, path, map[string]any{"starts_at": at.Add(30 * time.Minute).UTC().Format(time.RFC3339)}); code != http.StatusConflict {
		t.Errorf("a time already taken: %d %v", code, res)
	}
	if code, res := w.Call(tutor, http.MethodPost, path, map[string]any{"starts_at": at.Add(2 * time.Hour).UTC().Format(time.RFC3339)}); code != http.StatusOK || res["status"] != "booked" {
		t.Errorf("a free time: %d %v", code, res)
	}
}
