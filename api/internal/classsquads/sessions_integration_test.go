package classsquads

import (
	"context"
	"fmt"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/O-Mario88/maple-online-School/api/internal/reminders"
)

const teamsLink = "https://teams.microsoft.com/l/meetup-join/squad-1"

// session is a session as its teacher plans it, with a call where link is given.
func (r runWorld) session(starts time.Time, link string) map[string]any {
	out := map[string]any{"title": "Comparing business choices", "question": "Which option earns more if transport costs rise?", "starts_at": starts, "minutes": 30}
	if link != "" {
		out["meeting_link"], out["lobby_checked"] = link, true
	}
	return out
}

// plan plans a session and returns it as the teacher then reads it.
func (r runWorld) plan(body map[string]any) map[string]any {
	r.t.Helper()
	code, out := r.post(r.teacher, body, "sessions/")
	if code != http.StatusOK {
		r.t.Fatalf("plan a session = %d %v", code, out)
	}
	list := out["sessions"].([]any)
	return list[len(list)-1].(map[string]any)
}

func (r runWorld) does(what string, session map[string]any, body any) (int, map[string]any) {
	return r.post(r.teacher, body, "sessions/", int64(session["id"].(float64)), "/"+what+"/")
}

func (r runWorld) joins(learner int64, session map[string]any) (int, map[string]any) {
	return r.w.Call(learner, http.MethodPost, fmt.Sprintf("/api/v1/learner/squads/%s/sessions/%v/join/", r.madeSlug, session["id"]), nil)
}

// sessionsOf is the squad's sessions as a learner reads them, under this key.
func (r runWorld) sessionsOf(learner int64, key string) []any {
	r.t.Helper()
	_, body := r.w.Call(learner, http.MethodGet, "/api/v1/learner/squads/", nil)
	if strings.Contains(fmt.Sprint(body), teamsLink) {
		r.t.Error("the squads' page carries the call's link")
	}
	for _, x := range body["squads"].([]any) {
		if s := x.(map[string]any); s["id"] == r.madeSlug {
			return s[key].([]any)
		}
	}
	return nil
}

// startNow puts a session's start this long ago, as if its time had come.
func (r runWorld) startNow(session map[string]any, ago time.Duration) {
	r.t.Helper()
	r.exec(`UPDATE study_squad_sessions SET starts_at = $2, ends_at = $2::timestamptz + interval '30 minutes' WHERE id = $1`, int64(session["id"].(float64)), time.Now().Add(-ago))
}

// Audit 7A.5: "Recheck membership before displaying Join", "Keep links out of public chat and push previews".
func TestACallsLinkIsGivenOnlyToTheSquadWhileItIsOpen(t *testing.T) {
	r := newRoom(t)
	soon := time.Now().Add(48 * time.Hour)
	bad := map[string]map[string]any{
		"another site":    r.session(soon, "https://example.org/teams.microsoft.com"),
		"a time gone":     r.session(time.Now().Add(-time.Hour), ""),
		"unchecked lobby": {"title": "x", "question": "y", "starts_at": soon, "minutes": 30, "meeting_link": teamsLink},
		"too long":        {"title": "x", "question": "y", "starts_at": soon, "minutes": 300},
		"no question":     {"title": "x", "question": " ", "starts_at": soon, "minutes": 30},
	}
	for name, body := range bad {
		if code, out := r.post(r.teacher, body, "sessions/"); code != http.StatusBadRequest {
			t.Errorf("%s = %d %v", name, code, out)
		}
	}
	if code, _ := r.post(r.amina, r.session(soon, ""), "sessions/"); code != http.StatusNotFound {
		t.Errorf("a learner plans a session = %d", code)
	}
	r.exec(`UPDATE study_squads SET allow_video = false WHERE id = $1`, r.made)
	if code, _ := r.post(r.teacher, r.session(soon, teamsLink), "sessions/"); code != http.StatusBadRequest {
		t.Errorf("a call where the squad has none = %d", code)
	}
	r.exec(`UPDATE study_squads SET allow_video = true WHERE id = $1`, r.made)

	before := r.w.Notes(r.joel, "study")
	call := r.plan(r.session(soon, teamsLink))
	if r.w.Notes(r.joel, "study") != before+1 {
		t.Error("Joel was not told once")
	}
	if n := r.row(`SELECT count(*) FROM inbox_notifications WHERE body LIKE '%teams.%' OR link LIKE '%teams.%'`); n != 0 {
		t.Error("a notice carries the link")
	}
	if strings.Contains(fmt.Sprint(call), teamsLink) {
		t.Error("the list of sessions carries the link")
	}
	if code, _ := r.joins(r.amina, call); code != http.StatusConflict {
		t.Errorf("two days early = %d", code)
	}
	r.startNow(call, time.Minute)
	if code, body := r.joins(r.amina, call); code != http.StatusOK || body["link"] != teamsLink {
		t.Fatalf("Amina joins = %d %v", code, body)
	}
	if code, _ := r.joins(r.outsider, call); code != http.StatusNotFound {
		t.Errorf("somebody else joins = %d", code)
	}
	mine := r.sessionsOf(r.joel, "sessions")[0].(map[string]any)
	if mine["live"] != true || mine["call"] != true || mine["count"] != 1.0 {
		t.Errorf("Joel reads the session as %v", mine)
	}

	// Amina leaves the class: the link is not given again, and the teacher is told that somebody still has it.
	r.exec(`UPDATE classes_classenrollment SET status = 'withdrawn' WHERE enrolled_class_id = $1 AND student_id = $2`, r.class, r.amina)
	if code, _ := r.joins(r.amina, call); code != http.StatusNotFound {
		t.Errorf("Amina joins after she left = %d", code)
	}
	_, out := r.w.Call(r.teacher, http.MethodGet, r.at("sessions/"), nil)
	if s := out["sessions"].([]any)[0].(map[string]any); s["link_with_former_members"] != 1.0 {
		t.Errorf("the teacher reads %v", s["link_with_former_members"])
	}
	r.startNow(call, time.Hour)
	if code, _ := r.joins(r.joel, call); code != http.StatusConflict {
		t.Errorf("after it ended = %d", code)
	}
}

// Audit S08: "Retain one task, one team, an accessible chat alternative and equal marking opportunity."
func TestACallThatFailsIsTheSameSessionInWriting(t *testing.T) {
	r := newRoom(t)
	call := r.plan(r.session(time.Now().Add(time.Hour), teamsLink))
	question := fmt.Sprintf("%.0f", call["message_id"])
	room := r.readRoom(r.joel)
	if room[question]["pinned"] != true || room[question]["text"] != "Which option earns more if transport costs rise?" {
		t.Fatalf("the question in the room = %v", room[question])
	}
	r.startNow(call, time.Minute)
	if code, _ := r.does("written", call, map[string]any{"reason": ""}); code != http.StatusBadRequest {
		t.Errorf("no reason = %d", code)
	}
	if code, _ := r.does("written", call, map[string]any{"reason": "Teams is down.", "respond_by": time.Now().Add(time.Hour)}); code != http.StatusBadRequest {
		t.Errorf("an hour to answer = %d", code)
	}
	code, out := r.does("written", call, map[string]any{"reason": "Teams is down."})
	if code != http.StatusOK {
		t.Fatalf("in writing = %d %v", code, out)
	}
	now := out["sessions"].([]any)[0].(map[string]any)
	if now["id"] != call["id"] || now["way"] != "written" || now["message_id"] != call["message_id"] || len(now["not_yet"].([]any)) != 2 {
		t.Errorf("the session is now %v", now)
	}
	if code, _ := r.joins(r.joel, call); code != http.StatusConflict {
		t.Errorf("joining a call that is off = %d", code)
	}
	r.puts(r.joel, map[string]any{"body": "Maize, by 60,000.", "reply_to": question})
	mine := r.sessionsOf(r.joel, "sessions")[0].(map[string]any)
	if mine["answered"] != true || mine["live"] != true || mine["call"] != false {
		t.Errorf("Joel reads %v", mine)
	}

	if code, _ := r.does("close", call, map[string]any{"summary": ""}); code != http.StatusBadRequest {
		t.Errorf("closing with nothing decided = %d", code)
	}
	if code, body := r.does("close", call, map[string]any{"summary": "Maize earns more.", "unresolved": "What if the price falls?", "next_action": "Work out one price alone."}); code != http.StatusOK {
		t.Fatalf("close = %d %v", code, body)
	}
	past := r.sessionsOf(r.amina, "past_sessions")[0].(map[string]any)
	if past["summary"] != "Maize earns more." || past["next_action"] != "Work out one price alone." || len(r.sessionsOf(r.amina, "sessions")) != 0 {
		t.Errorf("Amina looks back on %v", past)
	}
	// Somebody who sees it differently may still say so until the day everyone was told, and not after it.
	r.puts(r.amina, map[string]any{"body": "Beans earn more if maize falls.", "reply_to": question})
	r.exec(`UPDATE study_squad_sessions SET starts_at = now() - interval '3 days', ends_at = now() - interval '2 days', respond_by = now() - interval '1 day' WHERE id = $1`, int64(call["id"].(float64)))
	if code, body := r.sends(r.amina, map[string]any{"body": "One more.", "reply_to": question}); code != http.StatusConflict || body["code"] != "session_over" {
		t.Errorf("after the last day = %d %v", code, body)
	}
	if code, _ := r.does("cancel", call, nil); code != http.StatusConflict {
		t.Errorf("cancelling a closed session = %d", code)
	}
}

func TestSessionsAvoidClashesAndLearnersTakeTurnsToLead(t *testing.T) {
	r := newRoom(t)
	at := time.Now().Add(72 * time.Hour)
	first := r.plan(r.session(at, ""))
	if code, body := r.post(r.teacher, r.session(at.Add(10*time.Minute), ""), "sessions/"); code != http.StatusConflict || body["code"] != "session_clash" {
		t.Errorf("a second session at the same time = %d %v", code, body)
	}
	anyway := r.session(at.Add(10*time.Minute), "")
	anyway["anyway"] = true
	second := r.plan(anyway)
	if first["facilitator_id"] == nil || first["facilitator_id"] == second["facilitator_id"] {
		t.Errorf("the same learner leads twice: %v then %v", first["facilitator_id"], second["facilitator_id"])
	}
	stranger := r.session(at.Add(24*time.Hour), "")
	stranger["facilitator_id"] = r.outsider
	if code, _ := r.post(r.teacher, stranger, "sessions/"); code != http.StatusBadRequest {
		t.Errorf("somebody else leads = %d", code)
	}
}

func TestAReminderFollowsItsSession(t *testing.T) {
	r := newRoom(t)
	planned := r.plan(r.session(time.Now().Add(48*time.Hour), ""))
	r.after(`DELETE FROM learner_reminders WHERE user_id = ANY($1)`, []int64{r.amina, r.joel})
	item := fmt.Sprintf("squad:%v", planned["id"])
	ask := func(who int64) int {
		code, _ := r.w.Call(who, http.MethodPost, "/api/v1/reminders/", map[string]any{"item": item})
		return code
	}
	if code := ask(r.amina); code != http.StatusCreated {
		t.Fatalf("remind Amina = %d", code)
	}
	if code := ask(r.joel); code != http.StatusCreated {
		t.Fatalf("remind Joel = %d", code)
	}
	if code := ask(r.outsider); code != http.StatusNotFound {
		t.Errorf("remind somebody else = %d", code)
	}
	if mine := r.sessionsOf(r.joel, "sessions")[0].(map[string]any); mine["count"] != 2.0 {
		t.Errorf("going = %v", mine["count"])
	}
	moved := time.Now().Add(96 * time.Hour)
	if code, body := r.does("move", planned, map[string]any{"starts_at": moved, "minutes": 30}); code != http.StatusOK {
		t.Fatalf("move = %d %v", code, body)
	}
	r.exec(`UPDATE classes_classenrollment SET status = 'withdrawn' WHERE enrolled_class_id = $1 AND student_id = $2`, r.class, r.amina)
	store := reminders.NewPostgresStore(r.w.Pool)
	deliver := func(at time.Time) {
		if _, err := store.Deliver(context.Background(), at); err != nil {
			t.Fatal(err)
		}
	}
	deliver(moved.Add(-time.Hour))
	if n := r.w.Notes(r.joel, "reminder"); n != 0 {
		t.Errorf("Joel was reminded at the old time (%d)", n)
	}
	deliver(moved.Add(-14 * time.Minute))
	if joel, amina := r.w.Notes(r.joel, "reminder"), r.w.Notes(r.amina, "reminder"); joel != 1 || amina != 0 {
		t.Errorf("reminded Joel %d times and Amina, who has left, %d", joel, amina)
	}
}
