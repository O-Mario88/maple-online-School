package livesessions

import (
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/access"
	"github.com/O-Mario88/maple-online-School/api/internal/msteams"
)

// arrival is what Maple keeps of a teacher coming to a lesson; nil when it keeps nothing.
type arrival struct {
	teacher int64
	joined  *time.Time
	source  string
}

func (w world) arrival(t *testing.T, session int64) *arrival {
	t.Helper()
	var a arrival
	err := w.w.Pool.QueryRow(t.Context(), `SELECT teacher_id, joined_at, source FROM live_session_hosts WHERE session_id = $1`, session).
		Scan(&a.teacher, &a.joined, &a.source)
	if err == pgx.ErrNoRows {
		return nil
	}
	if err != nil {
		t.Fatalf("the teacher's arrival: %v", err)
	}
	return &a
}

// The school's Lessons page follows whether teachers come to the lessons they scheduled, and on time: Maple keeps
// when the class's own teacher first opened the room, from two hours before the start until the end.
func TestATeachersArrivalAtTheirLessonIsKept(t *testing.T) {
	w := newWorld(t)
	id := w.session(t, w.lesson)
	join := func(who int64) int {
		code, _ := w.w.Call(who, http.MethodPost, sessionsURL+itoa(id)+"/join/", nil)
		return code
	}

	w.startsIn(t, id, 3*time.Hour)
	if code := join(w.teacher); code != http.StatusConflict || w.arrival(t, id) != nil {
		t.Errorf("three hours early: %d, kept %v", code, w.arrival(t, id))
	}
	w.startsIn(t, id, 5*time.Minute)
	join(w.student)
	join(w.colleague)
	if got := w.arrival(t, id); got != nil {
		t.Errorf("a learner or another teacher opening the room isn't its teacher coming: %+v", got)
	}
	// Someone setting up before the room opens to learners has come, though the API gives no link yet.
	w.startsIn(t, id, time.Hour)
	if code := join(w.teacher); code != http.StatusConflict {
		t.Errorf("an hour early: want 409, got %d", code)
	}
	first := w.arrival(t, id)
	if first == nil || first.teacher != w.teacher || first.joined == nil || first.source != "maple" {
		t.Fatalf("setting up an hour early: %+v", first)
	}
	w.startsIn(t, id, 5*time.Minute)
	if code := join(w.teacher); code != http.StatusOK {
		t.Fatalf("join: %d", code)
	}
	if again := w.arrival(t, id); again == nil || !again.joined.Equal(*first.joined) {
		t.Errorf("coming back keeps the first time: %+v, was %+v", again, first)
	}

	late := w.session(t, w.addLesson(t, "published"))
	w.startsIn(t, late, -3*time.Hour)
	if code, _ := w.w.Call(w.teacher, http.MethodPost, sessionsURL+itoa(late)+"/join/", nil); code != http.StatusConflict || w.arrival(t, late) != nil {
		t.Errorf("opening the room of a lesson that ended isn't coming to it: %d %+v", code, w.arrival(t, late))
	}
}

// A lesson moved to another day is a new appointment: coming to the old one doesn't count for it.
func TestMovingALessonForgetsAnEarlierArrival(t *testing.T) {
	w := newWorld(t)
	id := w.session(t, w.lesson)
	w.startsIn(t, id, 5*time.Minute)
	w.w.Call(w.teacher, http.MethodPost, sessionsURL+itoa(id)+"/join/", nil)
	if w.arrival(t, id) == nil {
		t.Fatal("the arrival wasn't kept")
	}
	w.startsIn(t, id, 26*time.Hour)
	if got := w.arrival(t, id); got != nil {
		t.Errorf("the lesson moved to tomorrow: %+v", got)
	}
}

// A teacher who went straight to Teams came too, at a time Maple doesn't know unless the report says.
func TestTeamsSaysATeacherCame(t *testing.T) {
	w := newWorld(t)
	ctx := t.Context()
	var email string
	if err := w.w.Pool.QueryRow(ctx, `SELECT lower(email) FROM accounts_user WHERE id = $1`, w.teacher).Scan(&email); err != nil {
		t.Fatalf("email: %v", err)
	}
	start := time.Now().Add(-2 * time.Hour).Truncate(time.Second)
	session := func(meeting string) int64 {
		id := w.session(t, w.addLesson(t, "published"))
		if _, err := w.w.Pool.Exec(ctx, `UPDATE live_sessions_livesession SET provider = 'microsoft_teams', provider_event_id = $2,
			scheduled_start = $3, duration_minutes = 60 WHERE id = $1`, id, meeting, start); err != nil {
			t.Fatalf("teams session: %v", err)
		}
		return id
	}
	timed, untimed, without := session("M-timed"), session("M-untimed"), session("M-without")
	came := start.Add(8 * time.Minute)
	f := &fakeTeams{on: true, people: map[string][]msteams.Attendee{
		"M-timed":   {{Email: email, Seconds: 1800, Joined: came}},
		"M-untimed": {{Email: email, Seconds: 1800}},
		"M-without": {{Email: strings.ToLower("someone.else@maple.example"), Seconds: 1800}},
	}}
	h := NewHandler(NewPostgresStore(w.w.Pool), access.NewLiveAllowance(w.w.Pool), w.w.Auth.RequireUser, WithTeams(f))
	if _, err := h.SyncTeamsAttendance(ctx, time.Now()); err != nil {
		t.Fatalf("sync: %v", err)
	}
	if got := w.arrival(t, timed); got == nil || got.joined == nil || !got.joined.Equal(came) || got.source != "teams" {
		t.Errorf("Teams' own time: %+v, want %v", got, came)
	}
	if got := w.arrival(t, untimed); got == nil || got.joined != nil {
		t.Errorf("without a time: %+v", got)
	}
	if got := w.arrival(t, without); got != nil {
		t.Errorf("a meeting the teacher wasn't in: %+v", got)
	}
}
