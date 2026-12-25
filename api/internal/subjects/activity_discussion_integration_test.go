package subjects

import (
	"context"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/account"
	"github.com/O-Mario88/maple-online-School/api/internal/activities"
	"github.com/O-Mario88/maple-online-School/api/internal/classsquads"
	"github.com/O-Mario88/maple-online-School/api/internal/library"
)

const (
	afterSubmission = "Discussion opens after submission"
	chatNotOpen     = "Squad chat is not open yet. It opens when your teacher can look after it."
)

// discussionWorld is an activity's world with the class's study squad, on an API whose squad chat is switched on
// (it is off unless the API is started with it), beside the squad's own room and the staff's squad tools.
type discussionWorld struct {
	activityWorld
	t      *testing.T
	squad  int64
	closed http.Handler // the same API as it is started by default: squad chat off
}

func newDiscussionWorld(t *testing.T) discussionWorld {
	t.Helper()
	aw := newActivityWorld(t)
	mount := func(chat bool) http.Handler {
		r := chi.NewRouter()
		NewHandler(aw.w.Pool, library.NewPostgresStore(aw.w.Pool), aw.w.Auth.RequireUser).WithSquadChat(chat).Mount(r)
		account.NewHandler(aw.w.Pool, aw.w.Auth.RequireUser).WithSquadChat(chat).Mount(r)
		classsquads.NewHandler(aw.w.Pool, aw.w.Auth.RequireUser).Mount(r)
		return r
	}
	d := discussionWorld{activityWorld: aw, t: t, closed: mount(false)}
	aw.w.Router = mount(true)
	d.squad = aw.scalar(`INSERT INTO study_squads (slug, name, class_id) VALUES ('talk-squad-' || $1::bigint, 'Fractions squad', $1) RETURNING id`, aw.class)
	t.Cleanup(func() { _, _ = aw.w.Pool.Exec(context.Background(), `DELETE FROM study_squads WHERE id = $1`, d.squad) })
	aw.w.OpenSquadChat(d.squad)
	return d
}

func (d discussionWorld) join(user int64, name string) {
	d.exec(`INSERT INTO study_squad_members (squad_id, user_id, member_key, display_name, avatar_asset)
		VALUES ($1, $2, 'u' || $2::bigint, $3, '/api/v1/site/assets/course/face-1.png')`, d.squad, user, name)
}

func (d discussionWorld) path(id int64, rest string) string {
	return fmt.Sprintf("/api/v1/learner/subjects/class-%d/activities/%d/%s", d.class, id, rest)
}

// talk reads a learner's discussion of an activity.
func (d discussionWorld) talk(learner, id int64) map[string]any {
	d.t.Helper()
	code, body := d.w.Call(learner, http.MethodGet, d.path(id, "discussion/"), nil)
	if code != http.StatusOK {
		d.t.Fatalf("the discussion = %d %v", code, body)
	}
	return body
}

func (d discussionWorld) say(learner, id int64, body map[string]any) (int, map[string]any) {
	return d.w.Call(learner, http.MethodPost, d.path(id, "discussion/messages/"), body)
}

func (d discussionWorld) teacherSays(teacher, id int64, body map[string]any) (int, map[string]any) {
	return d.staff(teacher, http.MethodPost, fmt.Sprintf("%d/discussions/%d/messages/", id, d.squad), body)
}

// handIn saves a learner's first answer and hands it in.
func (d discussionWorld) handIn(learner, id int64) {
	d.t.Helper()
	draft := map[string]any{"plan": "Count people per family first.", "response": "Shares by family size.", "evidence": map[string]any{
		"data_calculations":    map[string]string{"text": "600 ÷ 40 people = 15 litres each"},
		"recommended_solution": map[string]string{"text": "Share by the number of people."}}}
	if code, body := d.w.Call(learner, http.MethodPut, d.path(id, "attempt/"), draft); code != http.StatusOK {
		d.t.Fatalf("save = %d %v", code, body)
	}
	if code, body := d.w.Call(learner, http.MethodPost, d.path(id, "attempt/submit/"), nil); code != http.StatusOK {
		d.t.Fatalf("hand in = %d %v", code, body)
	}
}

func texts(messages any) []string {
	out := []string{}
	for _, m := range list2(messages) {
		out = append(out, fmt.Sprint(m.(map[string]any)["text"]))
	}
	return out
}

// Work that is assessed alone is discussed by the learner's squad only once it is handed in (Edwin's design of 24
// December 2026: "Restricted individual assessments should only permit discussion after the authorised release
// point"). The class's teacher writes and pins a question; the server holds every message to the safety rule,
// keeps the discussion out of the squad's own room, and the staff's squad tools read and moderate it.
func TestASquadDiscussesAnActivityOnceItsWorkIsHandedIn(t *testing.T) {
	d := newDiscussionWorld(t)
	code, made := d.staff(d.teacher2, http.MethodPost, "", d.water(true))
	if code != http.StatusCreated {
		t.Fatalf("create = %d %v", code, made)
	}
	if made["discussion"] != "after_hand_in" {
		t.Errorf("an activity's discussion policy, unless the teacher says otherwise = %v", made["discussion"])
	}
	id := num(made["id"])
	mate, loner := d.classmate(t), d.classmate(t)
	d.join(d.learner, "Amina N.")
	d.join(mate, "Joel K.")

	// Not in the squad: no discussion. In it, with work still to hand in: closed, and nothing of it is sent.
	if code, body := d.w.Call(loner, http.MethodGet, d.path(id, "discussion/"), nil); code != http.StatusNotFound {
		t.Errorf("a learner outside the squad reads its discussion = %d %v", code, body)
	}
	talk := d.talk(d.learner, id)
	if talk["closed"] != afterSubmission || talk["pinned"] != nil || len(list2(talk["messages"])) != 0 || len(list2(talk["members"])) != 0 {
		t.Errorf("the discussion before handing in = %v", talk)
	}
	if squad, _ := talk["squad"].(map[string]any); squad == nil || squad["name"] != "Fractions squad" || num(squad["members"]) != 2 {
		t.Errorf("the discussion's squad = %v", talk["squad"])
	}
	_, view := d.w.Call(d.learner, http.MethodGet, d.path(id, ""), nil)
	if card, _ := view["squad"].(map[string]any); card == nil || card["discussion_closed"] != afterSubmission {
		t.Errorf("the squad card before handing in = %v", view["squad"])
	}
	if code, body := d.say(d.learner, id, map[string]any{"text": "What did you get?"}); code != http.StatusForbidden || body["code"] != "discussion_closed" {
		t.Errorf("writing before handing in = %d %v", code, body)
	}

	// The class's teacher pins a question; no other teacher of the school, and nobody outside it, writes here.
	for who, user := range map[string]int64{"another teacher of the school": d.teacher2, "a teacher of another school": d.outsider, "a learner": d.learner} {
		if code, body := d.teacherSays(user, id, map[string]any{"text": "A question"}); code != http.StatusNotFound && code != http.StatusForbidden {
			t.Errorf("%s writes as the class's teacher = %d %v", who, code, body)
		}
	}
	code, pinned := d.teacherSays(d.teacher, id, map[string]any{"text": "  Would a larger family change your plan? Why?  ", "pin": true})
	if code != http.StatusCreated || pinned["text"] != "Would a larger family change your plan? Why?" || pinned["teacher"] != true {
		t.Fatalf("the teacher's pinned question = %d %v", code, pinned)
	}
	if got := d.talk(d.learner, id); got["pinned"] != nil {
		t.Errorf("a pinned question reaches a learner who has not handed in: %v", got["pinned"])
	}

	// Handing in opens it: the pinned question, the members, and a box to write in.
	d.handIn(d.learner, id)
	var teacherName string
	if err := d.w.Pool.QueryRow(context.Background(), `SELECT full_name FROM accounts_user WHERE id = $1`, d.teacher).Scan(&teacherName); err != nil {
		t.Fatal(err)
	}
	talk = d.talk(d.learner, id)
	pin, _ := talk["pinned"].(map[string]any)
	if talk["closed"] != "" || talk["write_closed"] != "" || pin == nil || pin["author"] != teacherName || pin["text"] != "Would a larger family change your plan? Why?" {
		t.Fatalf("the discussion after handing in = %v", talk)
	}
	if len(list2(talk["messages"])) != 0 {
		t.Errorf("the pinned question is also in the thread: %v", talk["messages"])
	}
	members := list2(talk["members"])
	if len(members) != 2 || members[0].(map[string]any)["name"] != "Amina N." || members[0].(map[string]any)["photo"] != "/api/v1/site/assets/course/face-1.png" {
		t.Errorf("the squad's members = %v", members)
	}
	for _, m := range members {
		if _, has := m.(map[string]any)["id"]; has {
			t.Errorf("a member's account id is sent to a learner: %v", m)
		}
	}
	_, view = d.w.Call(d.learner, http.MethodGet, d.path(id, ""), nil)
	if card := view["squad"].(map[string]any); card["discussion_closed"] != "" {
		t.Errorf("the squad card after handing in = %v", card)
	}

	// The learner writes; the server holds the message to the safety rule itself.
	code, first := d.say(d.learner, id, map[string]any{"text": "  I shared by people, 15 litres each.  "})
	if code != http.StatusCreated || first["text"] != "I shared by people, 15 litres each." || first["author"] != "Amina N." || first["teacher"] != false || first["mine"] != true {
		t.Fatalf("a learner's message = %d %v", code, first)
	}
	for why, text := range map[string]string{"a phone number": "Call me on 0772 123 456", "nothing": "   ", "an unkind word": "That is a stupid plan", "a link": "See www.answers-here.com/paper1"} {
		if code, body := d.say(d.learner, id, map[string]any{"text": text}); code != http.StatusBadRequest {
			t.Errorf("a message with %s = %d %v", why, code, body)
		}
	}

	// A squad member who has not handed in reads none of it; once they have, they read it and reply in its thread.
	if got := d.talk(mate, id); got["closed"] != afterSubmission || len(list2(got["messages"])) != 0 {
		t.Errorf("a member who has not handed in reads %v", got)
	}
	if code, body := d.say(mate, id, map[string]any{"text": "Same here", "reply_to": num(first["id"])}); code != http.StatusForbidden {
		t.Errorf("a member who has not handed in replies = %d %v", code, body)
	}
	d.handIn(mate, id)
	code, reply := d.say(mate, id, map[string]any{"text": "How did you get 15?", "reply_to": num(first["id"])})
	if code != http.StatusCreated || reply["author"] != "Joel K." {
		t.Fatalf("a reply = %d %v", code, reply)
	}
	if code, body := d.say(d.learner, id, map[string]any{"text": "600 divided by 40.", "reply_to": num(reply["id"])}); code != http.StatusCreated {
		t.Fatalf("a reply to a reply = %d %v", code, body)
	}
	if code, body := d.say(d.learner, id, map[string]any{"text": "To nobody", "reply_to": 1 << 40}); code != http.StatusNotFound {
		t.Errorf("a reply to a message that is not here = %d %v", code, body)
	}
	if code, body := d.teacherSays(d.teacher, id, map[string]any{"text": "Good. What if two families leave?"}); code != http.StatusCreated {
		t.Fatalf("the teacher's message = %d %v", code, body)
	}
	talk = d.talk(mate, id)
	thread := list2(talk["messages"])
	if got := texts(talk["messages"]); len(got) != 2 || got[0] != "I shared by people, 15 litres each." || got[1] != "Good. What if two families leave?" {
		t.Fatalf("the thread = %v", got)
	}
	root, last := thread[0].(map[string]any), thread[1].(map[string]any)
	if got := texts(root["replies"]); len(got) != 2 || got[0] != "How did you get 15?" || got[1] != "600 divided by 40." {
		t.Errorf("the first message's replies = %v", got)
	}
	if root["mine"] != false || last["teacher"] != true || last["author"] != teacherName || root["sent_at"] == nil {
		t.Errorf("as the classmate reads them: %v and %v", root, last)
	}

	// The discussion of an activity is not in the squad's own room, where a member who has not handed in reads.
	room := func() string {
		_, raw := d.w.Raw(mate, httptest.NewRequest(http.MethodGet, "/api/v1/learner/squads/", nil))
		return raw
	}
	if raw := room(); !strings.Contains(raw, "Fractions squad") || strings.Contains(raw, "15 litres each") {
		t.Errorf("the squad's room carries the activity's discussion, or no squad: %s", raw)
	}

	// The class's teacher reads it among the squad's messages, each marked with its activity and whether staff
	// wrote it, and takes a message out; learners no longer read it or its replies.
	code, staffView := d.w.Call(d.teacher, http.MethodGet, fmt.Sprintf("/api/v1/class-squads/%d/", d.squad), nil)
	if code != http.StatusOK {
		t.Fatalf("the teacher's read of the squad = %d %v", code, staffView)
	}
	kept := list2(staffView["messages"])
	if len(kept) != 5 {
		t.Fatalf("the squad's messages as staff read them = %v", kept)
	}
	if m := kept[0].(map[string]any); num(m["activity_id"]) != id || m["staff"] != true {
		t.Errorf("the teacher's question as staff read it = %v", m)
	}
	if m := kept[1].(map[string]any); num(m["activity_id"]) != id || m["staff"] != false {
		t.Errorf("a learner's message as staff read it = %v", m)
	}
	if code, body := d.w.Call(d.teacher, http.MethodPost, fmt.Sprintf("/api/v1/class-squads/%d/messages/%d/remove/", d.squad, num(first["id"])),
		map[string]any{"reason": "Gives the answer away"}); code != http.StatusOK && code != http.StatusNoContent {
		t.Fatalf("taking a message out = %d %v", code, body)
	}
	if got := texts(d.talk(mate, id)["messages"]); len(got) != 1 || got[0] != "Good. What if two families leave?" {
		t.Errorf("the thread after a message was taken out = %v", got)
	}

	// The API as it is started by default keeps the discussion to read: nothing a learner writes is stored.
	call := func(method, path string, body string) (int, string) {
		req := httptest.NewRequest(method, path, strings.NewReader(body))
		req.Header.Set("Content-Type", "application/json")
		opened := d.w.Router
		d.w.Router = d.closed
		defer func() { d.w.Router = opened }()
		return d.w.Raw(mate, req)
	}
	if code, raw := call(http.MethodGet, d.path(id, "discussion/"), ""); code != http.StatusOK || !strings.Contains(raw, chatNotOpen) || !strings.Contains(raw, "What if two families leave?") {
		t.Errorf("the discussion with squad chat off = %d %s", code, raw)
	}
	if code, raw := call(http.MethodPost, d.path(id, "discussion/messages/"), `{"text":"Hello"}`); code != http.StatusForbidden || !strings.Contains(raw, "chat_closed") {
		t.Errorf("writing with squad chat off = %d %s", code, raw)
	}

	// A member who leaves the class is out of the discussion from that moment.
	d.exec(`UPDATE classes_classenrollment SET status = 'withdrawn' WHERE enrolled_class_id = $1 AND student_id = $2`, d.class, mate)
	if code, body := d.w.Call(mate, http.MethodGet, d.path(id, "discussion/"), nil); code != http.StatusNotFound {
		t.Errorf("a learner who left the class reads the discussion = %d %v", code, body)
	}
}

// Where the teacher lets the squad talk while it works, the discussion is open from the start, closes while the
// second part is answered alone, and what is written after handing in is kept from those still working: it may
// give the first answer away, and says what the second part asks.
func TestADiscussionOpenWhileWorkingClosesForTheSecondPart(t *testing.T) {
	d := newDiscussionWorld(t)
	body := d.water(true)
	rubric := body["rubric"].(map[string]any)
	rubric["criteria"] = append(rubric["criteria"].([]any), map[string]any{"name": "Changed condition", "competency_id": nil, "evidence": "The second answer",
		"descriptors": map[string]string{"further_practice": "Leaves the first answer as it is", "developing": "Recalculates",
			"demonstrating": "Recalculates and explains the decision"}, "max_marks": 2, "second_part": true})
	body["second_part"] = map[string]any{"prompt": "A ninth family of five moves in. Would you change your plan?", "teacher_notes": "45 people now."}
	body["discussion"] = "anyone"
	if code, refused := d.staff(d.teacher2, http.MethodPost, "", body); code != http.StatusBadRequest {
		t.Errorf("a discussion policy Maple does not have = %d %v", code, refused)
	}
	body["discussion"] = "open"
	code, made := d.staff(d.teacher2, http.MethodPost, "", body)
	if code != http.StatusCreated || made["discussion"] != "open" {
		t.Fatalf("an activity discussed while it is worked on = %d %v", code, made)
	}
	id := num(made["id"])
	mate := d.classmate(t)
	d.join(d.learner, "Amina N.")
	d.join(mate, "Joel K.")

	// Open from the start, to read and to write.
	if talk := d.talk(d.learner, id); talk["closed"] != "" || talk["write_closed"] != "" {
		t.Fatalf("the discussion before starting = %v", talk)
	}
	code, early := d.say(d.learner, id, map[string]any{"text": "Do we count children as people?"})
	if code != http.StatusCreated {
		t.Fatalf("a message while working = %d %v", code, early)
	}
	if code, body := d.teacherSays(d.teacher, id, map[string]any{"text": "Read the situation again together.", "pin": true, "while_working": true}); code != http.StatusCreated {
		t.Fatalf("the teacher's note to those working = %d %v", code, body)
	}

	// With the first answer in, the second part is answered alone.
	d.handIn(mate, id)
	if talk := d.talk(mate, id); talk["closed"] != afterSubmission || len(list2(talk["messages"])) != 0 || talk["pinned"] != nil {
		t.Errorf("the discussion while the second part is answered = %v", talk)
	}
	if code, body := d.say(mate, id, map[string]any{"text": "What changes?"}); code != http.StatusForbidden {
		t.Errorf("writing while the second part is answered = %d %v", code, body)
	}
	if code, body := d.w.Call(mate, http.MethodPut, d.path(id, "attempt/second-part/"), map[string]any{"response": "With 45 people each gets 13 litres."}); code != http.StatusOK {
		t.Fatalf("answer the second part = %d %v", code, body)
	}
	if code, body := d.w.Call(mate, http.MethodPost, d.path(id, "attempt/second-part/submit/"), nil); code != http.StatusOK {
		t.Fatalf("hand in the second part = %d %v", code, body)
	}

	// Both parts in: everything is read, and what is written now is for those who have handed in.
	if code, body := d.teacherSays(d.teacher, id, map[string]any{"text": "A ninth family moves in. Would you change your plan?", "pin": true}); code != http.StatusCreated {
		t.Fatalf("the teacher's question on the second part = %d %v", code, body)
	}
	code, late := d.say(mate, id, map[string]any{"text": "With nine families it is 13 litres each."})
	if code != http.StatusCreated {
		t.Fatalf("a message after handing in = %d %v", code, late)
	}
	if code, body := d.say(mate, id, map[string]any{"text": "Yes, children count.", "reply_to": num(early["id"])}); code != http.StatusCreated {
		t.Fatalf("a reply after handing in to a message written while working = %d %v", code, body)
	}
	talk := d.talk(mate, id)
	if got := texts(talk["messages"]); len(got) != 2 || got[0] != "Do we count children as people?" || got[1] != "With nine families it is 13 litres each." {
		t.Errorf("the thread for a learner who has handed in = %v", got)
	}
	if pin, _ := talk["pinned"].(map[string]any); pin == nil || pin["text"] != "A ninth family moves in. Would you change your plan?" {
		t.Errorf("the pinned question for a learner who has handed in = %v", talk["pinned"])
	}

	// Still working: only what was written for those working, and no reply into what they cannot read.
	talk = d.talk(d.learner, id)
	thread := list2(talk["messages"])
	if got := texts(talk["messages"]); len(got) != 1 || got[0] != "Do we count children as people?" {
		t.Fatalf("the thread for a learner still working = %v", got)
	}
	if replies := list2(thread[0].(map[string]any)["replies"]); len(replies) != 0 {
		t.Errorf("a reply written after handing in reaches a learner still working: %v", replies)
	}
	if pin, _ := talk["pinned"].(map[string]any); pin == nil || pin["text"] != "Read the situation again together." {
		t.Errorf("the pinned note for a learner still working = %v", talk["pinned"])
	}
	if code, body := d.say(d.learner, id, map[string]any{"text": "Why 13?", "reply_to": num(late["id"])}); code != http.StatusNotFound {
		t.Errorf("a reply to a message the learner cannot read = %d %v", code, body)
	}

	// An activity nobody has started may still be edited: an edit that says nothing of the discussion keeps the
	// teacher's choice, and closing it closes it for everyone, the teacher included.
	body["title"] = "Sharing the borehole's water"
	body["discussion"] = "open"
	code, other := d.staff(d.teacher2, http.MethodPost, "", body)
	if code != http.StatusCreated {
		t.Fatalf("a second activity = %d %v", code, other)
	}
	second := num(other["id"])
	delete(body, "discussion")
	if code, kept := d.staff(d.teacher2, http.MethodPut, fmt.Sprintf("%d/", second), body); code != http.StatusOK || kept["discussion"] != "open" {
		t.Fatalf("an edit that leaves the discussion out = %d %v", code, kept)
	}
	body["discussion"] = "closed"
	if code, kept := d.staff(d.teacher2, http.MethodPut, fmt.Sprintf("%d/", second), body); code != http.StatusOK || kept["discussion"] != "closed" {
		t.Fatalf("closing the discussion = %d %v", code, kept)
	}
	if talk := d.talk(mate, second); talk["closed"] != "Your teacher has not opened a discussion for this activity." || len(list2(talk["messages"])) != 0 {
		t.Errorf("a closed discussion = %v", talk)
	}
	if code, body := d.say(mate, second, map[string]any{"text": "Anyone there?"}); code != http.StatusForbidden {
		t.Errorf("a learner writes in a discussion that is closed = %d %v", code, body)
	}
	if code, body := d.teacherSays(d.teacher, second, map[string]any{"text": "Anyone there?"}); code != http.StatusNotFound {
		t.Errorf("the teacher writes in a discussion that is closed = %d %v", code, body)
	}
	// One activity's discussion is not another's.
	if code, body := d.say(mate, second, map[string]any{"text": "Here too", "reply_to": num(late["id"])}); code == http.StatusCreated {
		t.Errorf("a reply across activities = %d %v", code, body)
	}
}

// One person cannot flood a squad's discussion: past the limit the API asks them to wait, and nobody else is held up.
func TestOnePersonCannotFloodADiscussion(t *testing.T) {
	d := newDiscussionWorld(t)
	body := d.water(true)
	body["discussion"] = "open"
	code, made := d.staff(d.teacher2, http.MethodPost, "", body)
	if code != http.StatusCreated {
		t.Fatalf("an activity discussed while it is worked on = %d %v", code, made)
	}
	id := num(made["id"])
	mate := d.classmate(t)
	d.join(d.learner, "Amina N.")
	d.join(mate, "Joel K.")

	for i := range activities.DiscussionPosts {
		if code, body := d.say(d.learner, id, map[string]any{"text": fmt.Sprintf("Step %d of my working.", i+1)}); code != http.StatusCreated {
			t.Fatalf("message %d = %d %v, want it stored", i+1, code, body)
		}
	}
	code, refused := d.say(d.learner, id, map[string]any{"text": "One more."})
	if code != http.StatusTooManyRequests || refused["code"] != "throttled" {
		t.Fatalf("a message past the limit = %d %v, want 429 throttled", code, refused)
	}
	if code, body := d.say(mate, id, map[string]any{"text": "I got the same."}); code != http.StatusCreated {
		t.Errorf("another member's message = %d %v, want it stored", code, body)
	}
	if got := len(texts(d.talk(mate, id)["messages"])); got != activities.DiscussionPosts+1 {
		t.Errorf("the thread holds %d messages, want %d", got, activities.DiscussionPosts+1)
	}
}

// A learner may be in several of their class's squads (Edwin's mockups of 24 December 2026). An activity is taken up by
// the one that studies its topic, whichever was made first; with none on the topic, by the first.
func TestAnActivityIsDiscussedInTheSquadThatStudiesItsTopic(t *testing.T) {
	d := newDiscussionWorld(t)
	mate := d.classmate(t)
	d.join(mate, "Joel O.")
	code, made := d.staff(d.teacher2, http.MethodPost, "", d.water(true))
	if code != http.StatusCreated {
		t.Fatalf("create = %d %v", code, made)
	}
	id := int64(made["id"].(float64))
	d.handIn(mate, id)
	if squad := d.talk(mate, id)["squad"].(map[string]any); squad["name"] != "Fractions squad" {
		t.Fatalf("the learner's one squad is %v", squad)
	}

	onTopic := d.scalar(`INSERT INTO study_squads (slug, name, class_id, topic_id) VALUES ('topic-squad-' || $1::bigint, 'On the topic', $1, $2) RETURNING id`, d.class, d.topics[0])
	t.Cleanup(func() { _, _ = d.w.Pool.Exec(context.Background(), `DELETE FROM study_squads WHERE id = $1`, onTopic) })
	d.exec(`INSERT INTO study_squad_members (squad_id, user_id, member_key, display_name) VALUES ($1, $2, 'u' || $2::bigint, 'Joel O.')`, onTopic, mate)
	if squad := d.talk(mate, id)["squad"].(map[string]any); squad["name"] != "On the topic" {
		t.Errorf("the discussion is %v's, want the squad on the activity's topic", squad)
	}
	_, view := d.w.Call(mate, http.MethodGet, d.path(id, ""), nil)
	if squad, _ := view["squad"].(map[string]any); squad["name"] != "On the topic" {
		t.Errorf("the page's squad card is %v, want the squad on the activity's topic", squad)
	}
}
