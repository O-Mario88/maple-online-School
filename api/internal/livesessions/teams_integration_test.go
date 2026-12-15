package livesessions

import (
	"context"
	"errors"
	"net/http"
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
