package livesessions

import (
	"context"
	"errors"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/access"
	"github.com/O-Mario88/maple-online-School/api/internal/msteams"
)

// fakeTeams makes meetings without Microsoft and records what it was asked for.
type fakeTeams struct {
	on      bool
	fail    bool
	subject string
	start   time.Time
	// people is each meeting's attendance by meeting id; a meeting missing from it has no report yet.
	people map[string][]msteams.Attendee
}

func (f *fakeTeams) Attendance(_ context.Context, meetingID string) ([]msteams.Attendee, error) {
	return f.people[meetingID], nil
}

func (f *fakeTeams) Enabled() bool { return f.on }

func (f *fakeTeams) CreateMeeting(_ context.Context, subject string, start, _ time.Time) (msteams.Meeting, error) {
	if f.fail {
		return msteams.Meeting{}, errors.New("microsoft answered 403 Forbidden")
	}
	f.subject, f.start = subject, start
	return msteams.Meeting{ID: "MSo1N2Y5", JoinURL: "https://teams.microsoft.com/l/meetup-join/19%3ameeting_x%40thread.v2/0"}, nil
}

func (w world) withTeams(f *fakeTeams) {
	r := chi.NewRouter()
	NewHandler(NewPostgresStore(w.w.Pool), access.NewLiveAllowance(w.w.Pool), w.w.Auth.RequireUser, WithTeams(f)).Mount(r)
	w.w.Router = r
}

// The class's teacher can have Maple make the session's Teams meeting; it replaces the room link.
func TestTeamsMeeting(t *testing.T) {
	w := newWorld(t)
	sess := w.session(t, w.lesson)
	url := sessionsURL + itoa(sess) + "/teams-meeting/"

	w.withTeams(&fakeTeams{})
	if code, body := w.w.Call(w.teacher, http.MethodPost, url, nil); code != http.StatusServiceUnavailable || body["code"] != "not_configured" {
		t.Fatalf("teams off: %d %v", code, body)
	}

	f := &fakeTeams{on: true}
	w.withTeams(f)
	for _, who := range []int64{w.student, w.colleague, w.outsider} {
		if code, _ := w.w.Call(who, http.MethodPost, url, nil); code != http.StatusForbidden && code != http.StatusNotFound {
			t.Errorf("user %d made a meeting: %d", who, code)
		}
	}
	code, body := w.w.Call(w.teacher, http.MethodPost, url, nil)
	if code != http.StatusOK || body["provider"] != "microsoft_teams" || body["provider_event_id"] != "MSo1N2Y5" ||
		body["meeting_link"] != "https://teams.microsoft.com/l/meetup-join/19%3ameeting_x%40thread.v2/0" {
		t.Fatalf("make meeting: %d %v", code, body)
	}
	if f.subject == "" || f.start.IsZero() {
		t.Errorf("the meeting wasn't named or timed: %q %v", f.subject, f.start)
	}

	w.withTeams(&fakeTeams{on: true, fail: true})
	if code, body := w.w.Call(w.teacher, http.MethodPost, url, nil); code != http.StatusBadGateway {
		t.Errorf("microsoft refused: %d %v", code, body)
	}
}

// After a Teams class ends, Maple fills the lesson's register from Teams' attendance report: learners of the class
// who were in the meeting are present with their minutes; a mark the teacher already made stays; each class once.
func TestSyncTeamsAttendance(t *testing.T) {
	w := newWorld(t)
	ctx := t.Context()
	pool := w.w.Pool
	email := func(user int64) string {
		var e string
		if err := pool.QueryRow(ctx, `SELECT email FROM accounts_user WHERE id = $1`, user).Scan(&e); err != nil {
			t.Fatalf("email: %v", err)
		}
		return strings.ToUpper(e)
	}
	teams := func(sess int64, meeting string, endedAgo time.Duration) {
		if _, err := pool.Exec(ctx, `UPDATE live_sessions_livesession SET provider = 'microsoft_teams', provider_event_id = $2,
			scheduled_start = $3, duration_minutes = 60 WHERE id = $1`, sess, meeting, time.Now().Add(-endedAgo-time.Hour)); err != nil {
			t.Fatalf("teams session: %v", err)
		}
	}
	held := w.session(t, w.lesson)
	teams(held, "M-held", 30*time.Minute)
	waiting := w.session(t, w.addLesson(t, "published"))
	teams(waiting, "M-waiting", 30*time.Minute)
	stale := w.session(t, w.addLesson(t, "published"))
	teams(stale, "M-stale", 30*time.Hour)
	if _, err := pool.Exec(ctx, `INSERT INTO lessons_lessonattendance (status, duration_minutes, recorded_at, lesson_id, student_id)
		VALUES ('late', 20, now(), $1, $2)`, w.lesson, w.classmate); err != nil {
		t.Fatalf("teacher's mark: %v", err)
	}

	f := &fakeTeams{on: true, people: map[string][]msteams.Attendee{"M-held": {
		{Email: strings.ToLower(email(w.student)), Seconds: 2700},
		{Email: strings.ToLower(email(w.classmate)), Seconds: 3000},
		{Email: strings.ToLower(email(w.outsider)), Seconds: 3600},
	}}}
	h := NewHandler(NewPostgresStore(pool), access.NewLiveAllowance(pool), w.w.Auth.RequireUser, WithTeams(f))
	n, err := h.SyncTeamsAttendance(ctx, time.Now())
	if err != nil || n != 2 {
		t.Fatalf("sync: %d sessions, %v (want the held class and the one too old to wait for)", n, err)
	}
	marks := func(lesson int64) map[int64]string {
		rows, err := pool.Query(ctx, `SELECT student_id, status || ' ' || duration_minutes FROM lessons_lessonattendance WHERE lesson_id = $1`, lesson)
		if err != nil {
			t.Fatalf("marks: %v", err)
		}
		out := map[int64]string{}
		for rows.Next() {
			var id int64
			var m string
			_ = rows.Scan(&id, &m)
			out[id] = m
		}
		return out
	}
	got := marks(w.lesson)
	if len(got) != 2 || got[w.student] != "present 45" || got[w.classmate] != "late 20" {
		t.Errorf("register: %v", got)
	}
	if n, err := h.SyncTeamsAttendance(ctx, time.Now()); err != nil || n != 0 {
		t.Errorf("second sync: %d %v", n, err)
	}
	var synced bool
	if err := pool.QueryRow(ctx, `SELECT attendance_synced_at IS NOT NULL FROM live_sessions_livesession WHERE id = $1`, waiting).Scan(&synced); err != nil || synced {
		t.Errorf("a class without its report yet was marked done: %v %v", synced, err)
	}
}
