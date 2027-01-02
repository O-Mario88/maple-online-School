package studyrecs

import (
	"context"
	"fmt"
	"net/http"
	"strings"
	"testing"
	"time"
)

func (s world) lastNote(t *testing.T, user int64, kind string) (title, body, link string) {
	t.Helper()
	if err := s.w.Pool.QueryRow(context.Background(), `SELECT title, body, link FROM inbox_notifications WHERE user_id = $1 AND kind = $2 ORDER BY id DESC LIMIT 1`,
		user, kind).Scan(&title, &body, &link); err != nil {
		t.Fatalf("last note: %v", err)
	}
	return title, body, link
}

// Fault A25: a teacher set study with a way for the parent to help, and the parent was never told of either.
func TestAParentIsToldWhatWasSetAndHowToHelp(t *testing.T) {
	s := newWorld(t)
	s.publish(t, s.teacher, "told", s.rec([]int64{s.learner}, nil))
	if n := s.w.Notes(s.parent, "assignment"); n != 1 {
		t.Fatalf("the learner's parent is told once: %d", n)
	}
	_, body, link := s.lastNote(t, s.parent, "assignment")
	if !strings.Contains(body, "Algebra in Context") || !strings.Contains(body, "ask why a minus sign changes both terms") || link != "/family/academics" {
		t.Errorf("what was set, how to help and where: %q %q", body, link)
	}
	if strings.Contains(body, "Watch the sign") {
		t.Errorf("the teacher's own note stays theirs: %q", body)
	}
	if n := s.w.Notes(s.otherParent, "assignment"); n != 0 {
		t.Errorf("nobody else's parent is told: %d", n)
	}
}

func TestAParentIsNotToldWhenTheTeacherSaysNotTo(t *testing.T) {
	s := newWorld(t)
	if code, _ := s.publish(t, s.teacher, "untold", s.rec([]int64{s.learner}, map[string]any{"tell_parents": false})); code != http.StatusCreated {
		t.Fatalf("setting it: %d", code)
	}
	if n := s.w.Notes(s.parent, "assignment"); n != 0 {
		t.Errorf("the parent is told %d times", n)
	}
}

func TestTheTeacherHearsOnceThatAFamilyHelped(t *testing.T) {
	s := newWorld(t)
	_, pub := s.publish(t, s.teacher, "helped", s.rec([]int64{s.learner}, nil))
	act := fmt.Sprintf("/api/v1/parent/children/%d/study-support/%d/tried/", s.learner, num(pub["id"]))
	for range 2 {
		if code, res := s.w.Call(s.parent, http.MethodPost, act, nil); code != http.StatusCreated {
			t.Fatalf("we did this: %d %v", code, res)
		}
	}
	if n := s.w.Notes(s.teacher, "study"); n != 1 {
		t.Fatalf("told once: %d", n)
	}
	if title, body, _ := s.lastNote(t, s.teacher, "study"); title != "A parent helped with your study task" || !strings.Contains(body, "Equations with brackets") {
		t.Errorf("what the teacher reads: %q %q", title, body)
	}
}

func TestAParentIsRemindedAtTheTimeTheyChose(t *testing.T) {
	s := newWorld(t)
	ctx := context.Background()
	_, pub := s.publish(t, s.teacher, "time", s.rec([]int64{s.learner}, nil))
	support := fmt.Sprintf("/api/v1/parent/children/%d/study-support/", s.learner)
	plan := func(at string) int {
		code, _ := s.w.Call(s.parent, http.MethodPost, fmt.Sprintf("%s%d/schedule/", support, num(pub["id"])), map[string]any{"scheduled_for": at})
		return code
	}
	now := time.Now()
	if plan("") != http.StatusBadRequest || plan(now.Add(-time.Hour).Format(time.RFC3339)) != http.StatusBadRequest {
		t.Error("a time still to come is needed")
	}
	first, second := now.Add(2*time.Hour), now.Add(26*time.Hour)
	if plan(first.Format(time.RFC3339)) != http.StatusCreated || plan(second.Format(time.RFC3339)) != http.StatusCreated {
		t.Fatal("a time is kept")
	}
	_, got := s.w.Call(s.parent, http.MethodGet, support, nil)
	actions := got["results"].([]any)[0].(map[string]any)["actions"].([]any)
	if at, _ := time.Parse(time.RFC3339, fmt.Sprint(actions[len(actions)-1].(map[string]any)["scheduled_for"])); !at.Equal(second.Truncate(time.Second)) {
		t.Errorf("the page reads the time chosen: %v", actions)
	}
	tell := func(at time.Time) int {
		t.Helper()
		if _, err := RemindFamilies(ctx, s.w.Pool, at); err != nil {
			t.Fatalf("remind: %v", err)
		}
		return s.w.Notes(s.parent, "reminder")
	}
	if n := tell(first.Add(time.Minute)); n != 0 {
		t.Errorf("a time that was changed reminds nobody: %d", n)
	}
	if n := tell(second.Add(time.Minute)); n != 1 {
		t.Errorf("reminded at the time chosen: %d", n)
	}
	if n := tell(second.Add(2 * time.Minute)); n != 1 {
		t.Errorf("reminded once: %d", n)
	}
	if _, body, link := s.lastNote(t, s.parent, "reminder"); !strings.Contains(body, "quiet minutes") || link != "/family/academics" {
		t.Errorf("the reminder says what to do: %q %q", body, link)
	}
}

func TestAFamilyThatAlreadyHelpedIsNotReminded(t *testing.T) {
	s := newWorld(t)
	_, pub := s.publish(t, s.teacher, "done", s.rec([]int64{s.learner}, nil))
	base := fmt.Sprintf("/api/v1/parent/children/%d/study-support/%d/", s.learner, num(pub["id"]))
	at := time.Now().Add(time.Hour)
	s.w.Call(s.parent, http.MethodPost, base+"schedule/", map[string]any{"scheduled_for": at.Format(time.RFC3339)})
	s.w.Call(s.parent, http.MethodPost, base+"tried/", nil)
	if _, err := RemindFamilies(context.Background(), s.w.Pool, at.Add(time.Minute)); err != nil {
		t.Fatal(err)
	}
	if n := s.w.Notes(s.parent, "reminder"); n != 0 {
		t.Errorf("done, so nothing to remind them of: %d", n)
	}
}
