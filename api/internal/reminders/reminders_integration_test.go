package reminders

import (
	"context"
	"fmt"
	"net/http"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

func newWorld(t *testing.T) (*testkit.World, *dbgen.Queries, *[]int64) {
	w := testkit.New(t)
	r := chi.NewRouter()
	NewHandler(NewPostgresStore(w.Pool), w.Auth.RequireUser).Mount(r)
	w.Router = r
	lessons := &[]int64{}
	// Runs before testkit removes the people (cleanups run last-first).
	t.Cleanup(func() {
		ctx := context.Background()
		people := `(SELECT id FROM accounts_user WHERE email LIKE '%@testkit.test')`
		_, _ = w.Pool.Exec(ctx, `DELETE FROM learner_reminders WHERE user_id IN `+people)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM open_classes WHERE title LIKE 'Test reminder %'`)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM live_sessions_livesession WHERE lesson_id = ANY($1)`, *lessons)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM lessons_lesson WHERE id = ANY($1)`, *lessons)
	})
	return w, dbgen.New(w.Pool), lessons
}

func scalar(t *testing.T, w *testkit.World, query string, args ...any) int64 {
	t.Helper()
	var id int64
	if err := w.Pool.QueryRow(context.Background(), query, args...).Scan(&id); err != nil {
		t.Fatal(err)
	}
	return id
}

// liveClass is a live session of the class, starting in d.
func liveClass(t *testing.T, w *testkit.World, lessons *[]int64, class int64, d time.Duration) int64 {
	t.Helper()
	start := time.Now().Add(d)
	lesson := scalar(t, w, `INSERT INTO lessons_lesson (title, access_mode, scheduled_at, published_at, created_at, parent_class_id)
		VALUES ('Fractions and Decimals', 'published', $1, now(), now(), $2) RETURNING id`, start, class)
	*lessons = append(*lessons, lesson)
	return scalar(t, w, `INSERT INTO live_sessions_livesession (meeting_link, provider, scheduled_start, duration_minutes, capacity,
		enrolled_count, status, artifact_sync_status, lesson_id) VALUES ('https://meet.google.com/abc-defg-hij', 'google_meet', $1, 45, 40, 0, 'scheduled', 'none', $2) RETURNING id`, start, lesson)
}

func TestALearnerSetsAReminderThatArrivesBeforeTheClass(t *testing.T) {
	w, q, lessons := newWorld(t)
	school := w.School("Reminder School")
	teacher := w.Person("teacher", "", 0)
	learner := w.Person("student", "", 0)
	class := w.Class(school, teacher)
	w.Enrol(class, learner)
	later := liveClass(t, w, lessons, class, 3*time.Hour)
	soon := liveClass(t, w, lessons, class, 5*time.Minute)
	other := liveClass(t, w, lessons, w.Class(school, teacher), 3*time.Hour)
	open, err := q.CreateOpenClass(context.Background(), dbgen.CreateOpenClassParams{Title: "Test reminder Time Management", Subject: "Exam Tips", Kind: "class",
		HostLabel: "Maple Teachers", StartsAt: pgtype.Timestamptz{Time: time.Now().Add(26 * time.Hour), Valid: true}, Minutes: 45, MeetingLink: "https://meet.google.com/abc-defg-hij"})
	if err != nil {
		t.Fatal(err)
	}

	remind := func(item string) (int, map[string]any) {
		return w.Call(learner, http.MethodPost, "/api/v1/reminders/", map[string]any{"item": item})
	}
	code, res := remind(fmt.Sprintf("live:%d", later))
	if code != http.StatusCreated || res["title"] != "Fractions and Decimals" {
		t.Fatalf("remind me: %d %v", code, res)
	}
	sendAt, _ := time.Parse(time.RFC3339, res["send_at"].(string))
	if d := time.Until(sendAt); d < 2*time.Hour+40*time.Minute || d > 2*time.Hour+50*time.Minute {
		t.Errorf("sent 15 minutes before the start: %v", sendAt)
	}
	if code, _ := remind(fmt.Sprintf("live:%d", later)); code != http.StatusOK {
		t.Errorf("a second tap keeps the one reminder: %d", code)
	}
	if code, _ := remind(fmt.Sprintf("open:%d", open)); code != http.StatusCreated {
		t.Errorf("remind me about an open class: %d", code)
	}
	if code, _ := remind(fmt.Sprintf("live:%d", other)); code != http.StatusNotFound {
		t.Errorf("only for a class you're in: %d", code)
	}
	if code, _ := remind("lesson:1"); code != http.StatusBadRequest {
		t.Errorf("an unknown kind is refused: %d", code)
	}

	_, mine := w.Call(learner, http.MethodGet, "/api/v1/reminders/", nil)
	if len(mine["results"].([]any)) != 2 {
		t.Errorf("my reminders: %v", mine)
	}
	if code, _ := w.Call(learner, http.MethodDelete, fmt.Sprintf("/api/v1/reminders/?item=open:%d", open), nil); code != http.StatusNoContent {
		t.Errorf("turn a reminder off: %d", code)
	}
	_, mine = w.Call(learner, http.MethodGet, "/api/v1/reminders/", nil)
	if len(mine["results"].([]any)) != 1 {
		t.Errorf("one reminder left: %v", mine)
	}

	if code, _ := remind(fmt.Sprintf("live:%d", soon)); code != http.StatusCreated {
		t.Fatalf("remind me about one starting in five minutes: %d", code)
	}
	store := NewPostgresStore(w.Pool)
	sent, err := store.Deliver(context.Background(), time.Now())
	if err != nil || sent < 1 {
		t.Fatalf("the due reminder goes out: %d %v", sent, err)
	}
	if w.Notes(learner, "reminder") != 1 {
		t.Error("the learner gets a notification")
	}
	if again, _ := store.Deliver(context.Background(), time.Now()); w.Notes(learner, "reminder") != 1 {
		t.Errorf("a reminder is sent once (%d more sent)", again)
	}
}

func TestALearnerWhoAskedIsRemindedAtTheirStudyTimeOnceADay(t *testing.T) {
	w, _, _ := newWorld(t)
	ctx := context.Background()
	store := NewPostgresStore(w.Pool)
	asked := w.Person("student", "", 0)
	didNot := w.Person("student", "", 0)
	evening := w.Person("student", "", 0)
	for _, p := range []struct {
		id     int64
		time   string
		remind bool
	}{{asked, "after_school", true}, {didNot, "after_school", false}, {evening, "evening", true}} {
		if _, err := w.Pool.Exec(ctx, `INSERT INTO learner_preferences (account_id, daily_goal_minutes, study_time) VALUES ($1, 30, $2)`, p.id, p.time); err != nil {
			t.Fatal(err)
		}
		if _, err := w.Pool.Exec(ctx, `INSERT INTO learner_settings (account_id, study_reminders) VALUES ($1, $2)`, p.id, p.remind); err != nil {
			t.Fatal(err)
		}
	}
	monday := time.Date(2026, 10, 26, 16, 40, 0, 0, time.FixedZone("EAT", 3*60*60))
	if _, err := store.DeliverStudy(ctx, monday); err != nil {
		t.Fatal(err)
	}
	if _, err := store.DeliverStudy(ctx, monday.Add(time.Hour)); err != nil {
		t.Fatal(err)
	}
	notes := func(id int64) int64 {
		return scalar(t, w, `SELECT count(*) FROM inbox_notifications WHERE user_id = $1 AND kind = 'study_reminder' AND title = 'Time to study' AND body LIKE 'Your goal today is 30 minutes.%'`, id)
	}
	if n := notes(asked); n != 1 {
		t.Errorf("the learner who asked is reminded once at their study time: %d", n)
	}
	// D-43: the reminder opens the learner's study plan, a page they have.
	if n := scalar(t, w, `SELECT count(*) FROM inbox_notifications WHERE user_id = $1 AND kind = 'study_reminder' AND link = '/learn/plan'`, asked); n != 1 {
		t.Errorf("the study reminder opens My Plan: %d", n)
	}
	if n := notes(didNot) + notes(evening); n != 0 {
		t.Errorf("no reminder for a learner who didn't ask, or whose study time hasn't come: %d", n)
	}
	if _, err := store.DeliverStudy(ctx, monday.Add(24*time.Hour)); err != nil {
		t.Fatal(err)
	}
	if n := notes(asked); n != 2 {
		t.Errorf("and again the next day: %d", n)
	}
}

// A tutoring session is on the learner's schedule once it is booked, so it can have a reminder like any other class.
func TestABookedTutoringSessionCanHaveAReminder(t *testing.T) {
	w, _, _ := newWorld(t)
	tutor, learner := w.Person("teacher", "", 0), w.Person("student", "", 0)
	if _, err := w.Pool.Exec(context.Background(), `INSERT INTO tutor_profiles (user_id, subject, price_minor, currency, session_minutes, meeting_link, available)
		VALUES ($1, 'Mathematics', 25000, 'UGX', 50, 'https://meet.google.com/abc-defg-hij', true)`, tutor); err != nil {
		t.Fatal(err)
	}
	book := func(status string) int64 {
		return scalar(t, w, `INSERT INTO tutor_bookings (learner_id, tutor_id, subject, starts_at, minutes, price_minor, currency, status, idempotency_key, kind)
			VALUES ($1, $2, 'Fractions clinic', now() + interval '1 day', 60, 15000, 'UGX', $3, $3, 'group') RETURNING id`, learner, tutor, status)
	}
	booked, invited := book("booked"), book("invited")
	remind := func(user, id int64) (int, map[string]any) {
		return w.Call(user, http.MethodPost, "/api/v1/reminders/", map[string]any{"item": fmt.Sprintf("tutoring:%d", id)})
	}
	if code, res := remind(learner, booked); code != http.StatusCreated || res["title"] != "Tutoring: Fractions clinic" {
		t.Errorf("their booked session: %d %v", code, res)
	}
	if code, _ := remind(learner, invited); code != http.StatusNotFound {
		t.Errorf("an unpaid place isn't on the schedule: %d", code)
	}
	if code, _ := remind(w.Person("student", "", 0), booked); code != http.StatusNotFound {
		t.Errorf("someone else's session: %d", code)
	}
}
