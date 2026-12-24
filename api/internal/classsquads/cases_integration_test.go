package classsquads

import (
	"context"
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"testing"
)

// cases are the moderation queue as somebody reads it.
func (r runWorld) cases(who int64) []any {
	r.t.Helper()
	code, body := r.w.Call(who, http.MethodGet, "/api/v1/class-squads/cases/", nil)
	if code != http.StatusOK {
		r.t.Fatalf("the queue = %d %v", code, body)
	}
	return body["cases"].([]any)
}

func (r runWorld) decide(who int64, id any, decision, note string) (int, map[string]any) {
	return r.w.Call(who, http.MethodPost, fmt.Sprintf("/api/v1/class-squads/cases/%v/decide/", id), map[string]any{"decision": decision, "note": note})
}

// sent stores a learner's message through the API and returns its id.
func (r runWorld) sent(learner int64, text string) int64 {
	r.t.Helper()
	code, body := r.says(learner, text)
	if code != http.StatusCreated {
		r.t.Fatalf("a message = %d %v", code, body)
	}
	id, _ := strconv.ParseInt(body["id"].(string), 10, 64)
	return id
}

// room is what a learner reads in the squad's room, by message id.
func (r runWorld) room(learner int64) map[string]map[string]any {
	r.t.Helper()
	_, body := r.w.Call(learner, http.MethodGet, "/api/v1/learner/squads/", nil)
	out := map[string]map[string]any{}
	for _, one := range body["squads"].([]any) {
		if sq := one.(map[string]any); sq["id"] == r.madeSlug {
			for _, m := range sq["chat"].([]any) {
				msg := m.(map[string]any)
				out[msg["id"].(string)] = msg
			}
		}
	}
	return out
}

func (r runWorld) report(learner, message int64, reason string) {
	r.t.Helper()
	body := map[string]any{"reason": reason}
	if message != 0 {
		body["message_id"] = fmt.Sprint(message)
	}
	if code, got := r.w.Call(learner, http.MethodPost, "/api/v1/learner/squads/"+r.madeSlug+"/reports/", body); code != http.StatusCreated {
		r.t.Fatalf("a report = %d %v", code, got)
	}
}

// Edwin's mockup of the queue: a learner's report, the conversation around it, and keep, remove or escalate.
func TestAReportedMessageIsOneCaseTheTeacherDecides(t *testing.T) {
	r := newRunWorld(t)
	r.openChat()
	before := r.sent(r.amina, "Why do we subtract 6 from both sides?")
	unkind := r.sent(r.joel, "That is so easy, stop asking.")
	after := r.sent(r.amina, "It keeps the equation balanced.")
	r.add(r.teacher, r.made, r.ruth)
	r.report(r.amina, unkind, "Unkind language")
	r.report(r.ruth, unkind, "He is rude to Amina")

	queue := r.cases(r.teacher)
	if len(queue) != 1 {
		t.Fatalf("two reports of one message make %d cases, want one: %v", len(queue), queue)
	}
	c := queue[0].(map[string]any)
	reasons, _ := c["reasons"].([]any)
	thread, _ := c["thread"].([]any)
	if c["kind"] != "report" || c["message_id"] != float64(unkind) || len(reasons) != 2 || reasons[0] != "Unkind language" || c["decided"] != nil ||
		c["may_decide"] != true || c["squad"] != "Business Arithmetic" || c["class_id"] != float64(r.class) || len(thread) != 3 || byID(thread, "id", before)["flagged"] != false || byID(thread, "id", unkind)["flagged"] != true ||
		byID(thread, "id", after) == nil {
		t.Fatalf("the case = %v", c)
	}
	// "Reporter identity protected": who reported is in nothing staff are sent.
	if all := fmt.Sprint(c, r.read(r.teacher)); strings.Contains(all, "reporter") {
		t.Errorf("staff are sent who reported: %v", all)
	}
	if got := r.cases(r.amina); len(got) != 0 {
		t.Errorf("a learner reads the queue: %v", got)
	}
	if code, _ := r.decide(r.amina, c["id"], "keep", ""); code != http.StatusNotFound {
		t.Errorf("a learner decides = %d, want 404", code)
	}
	if code, _ := r.decide(r.teacher, c["id"], "ban", "x"); code != http.StatusBadRequest {
		t.Errorf("an unknown decision = %d, want 400", code)
	}
	if code, _ := r.decide(r.teacher, c["id"], "remove", " "); code != http.StatusBadRequest {
		t.Errorf("removing without a note = %d, want 400", code)
	}
	if code, body := r.decide(r.teacher, c["id"], "remove", "Unkind to a classmate."); code != http.StatusOK {
		t.Fatalf("removing = %d %v", code, body)
	}
	if _, still := r.room(r.amina)[fmt.Sprint(unkind)]; still {
		t.Error("learners still read the removed message")
	}
	decided, _ := r.cases(r.teacher)[0].(map[string]any)["decided"].(map[string]any)
	if decided["decision"] != "remove" || decided["note"] != "Unkind to a classmate." || decided["by"] == "" {
		t.Errorf("the decision = %v", decided)
	}
	if code, _ := r.decide(r.head, c["id"], "keep", ""); code != http.StatusConflict {
		t.Errorf("deciding twice = %d, want 409", code)
	}
	if n, reason := r.events("case_decided"); n != 1 || reason != "Unkind to a classmate." {
		t.Errorf("the log holds %d decisions (%q)", n, reason)
	}
	if n, detail := r.logged(t, "Decided a study squad case"); n != 1 || strings.Contains(detail, "Unkind") {
		t.Errorf("the school's log holds %d entries (%q), want one without the note", n, detail)
	}
	// "Restore incorrectly restricted messages."
	if code, body := r.post(r.teacher, nil, "messages/", unkind, "/restore/"); code != http.StatusOK {
		t.Fatalf("restoring = %d %v", code, body)
	}
	if _, back := r.room(r.amina)[fmt.Sprint(unkind)]; !back {
		t.Error("the restored message is not back")
	}
	if n, _ := r.events("message_restored"); n != 1 {
		t.Errorf("the log holds %d restored messages, want 1", n)
	}
}

// The mockup's "Link held for review": the squad sees a link once somebody who looks after it has.
func TestALinkIsHeldUntilAModeratorKeepsIt(t *testing.T) {
	r := newRunWorld(t)
	r.openChat()
	code, body := r.says(r.joel, "This page lists market prices: prices.example.org/kampala")
	if code != http.StatusCreated || body["held"] != true {
		t.Fatalf("a message with a link = %d %v, want it held", code, body)
	}
	held := body["id"].(string)
	for name, who := range map[string]int64{"the sender": r.joel, "a member": r.amina} {
		if _, there := r.room(who)[held]; there {
			t.Errorf("%s reads the held message", name)
		}
	}
	if r.w.Notes(r.teacher, "squad_report") != 1 {
		t.Error("the teacher is not told that something waits")
	}
	// A link never carries contact details or unkind words past the check.
	for _, text := range []string{"call 0772 123 456 or see example.com", "you are stupid, see example.com"} {
		if code, body := r.says(r.joel, text); code != http.StatusBadRequest || body["code"] != "held_back" {
			t.Errorf("%q = %d %v, want 400", text, code, body)
		}
	}
	c := r.cases(r.teacher)[0].(map[string]any)
	if c["kind"] != "link" || c["thread"].([]any)[0].(map[string]any)["state"] != "held" {
		t.Fatalf("the case = %v", c)
	}
	if code, body := r.decide(r.teacher, c["id"], "keep", ""); code != http.StatusOK {
		t.Fatalf("keeping the link = %d %v", code, body)
	}
	if _, there := r.room(r.amina)[held]; !there {
		t.Error("the squad does not see the link that was kept")
	}
}

// Escalating hides the message, tells the headteacher, and leaves the decision to them.
func TestAnEscalatedCaseIsTheHeadteachersToDecide(t *testing.T) {
	r := newRunWorld(t)
	r.openChat()
	worry := r.sent(r.joel, "I do not want to go home tonight.")
	if code, _ := r.post(r.teacher, map[string]any{"note": ""}, "messages/", worry, "/escalate/"); code != http.StatusBadRequest {
		t.Errorf("escalating without a note = %d, want 400", code)
	}
	if code, body := r.post(r.teacher, map[string]any{"note": "He may not be safe."}, "messages/", worry, "/escalate/"); code != http.StatusOK {
		t.Fatalf("escalating = %d %v", code, body)
	}
	if _, there := r.room(r.amina)[fmt.Sprint(worry)]; there {
		t.Error("the squad still reads the escalated message")
	}
	if n := r.w.Notes(r.head, "squad_escalated"); n != 1 {
		t.Fatalf("the headteacher has %d notices, want 1", n)
	}
	var notice string
	if err := r.w.Pool.QueryRow(context.Background(), `SELECT title || ' ' || body FROM inbox_notifications WHERE user_id = $1 AND kind = 'squad_escalated'`, r.head).Scan(&notice); err != nil {
		t.Fatal(err)
	}
	if strings.Contains(notice, "home") || strings.Contains(notice, "safe.") {
		t.Errorf("the notice carries the message or the note: %q", notice)
	}
	mine := r.cases(r.teacher)[0].(map[string]any)
	escalated, _ := mine["escalated"].(map[string]any)
	if escalated["note"] != "He may not be safe." || mine["may_decide"] != false {
		t.Errorf("the teacher's view of the case = %v", mine)
	}
	if code, _ := r.decide(r.teacher, mine["id"], "keep", ""); code != http.StatusConflict {
		t.Errorf("the teacher decides an escalated case = %d, want 409", code)
	}
	if code, _ := r.post(r.teacher, nil, "messages/", worry, "/restore/"); code != http.StatusConflict {
		t.Errorf("the teacher restores an escalated message = %d, want 409", code)
	}
	if code, _ := r.decide(r.head, mine["id"], "escalate", "Again."); code != http.StatusConflict {
		t.Errorf("escalating twice = %d, want 409", code)
	}
	if theirs := r.cases(r.head)[0].(map[string]any); theirs["may_decide"] != true {
		t.Errorf("the headteacher's view of the case = %v", theirs)
	}
	if code, body := r.decide(r.head, mine["id"], "remove", "Spoken with the family."); code != http.StatusOK {
		t.Fatalf("the headteacher decides = %d %v", code, body)
	}
	if code, _ := r.post(r.teacher, nil, "messages/", worry, "/restore/"); code != http.StatusConflict {
		t.Errorf("the teacher undoes the headteacher's decision = %d, want 409", code)
	}
}

// Ending a squad does not take an escalated case away from the people who must decide it.
func TestACaseOutlivesItsSquad(t *testing.T) {
	r := newRunWorld(t)
	r.openChat()
	worry := r.sent(r.joel, "I do not want to go home tonight.")
	if code, body := r.post(r.teacher, map[string]any{"note": "He may not be safe."}, "messages/", worry, "/escalate/"); code != http.StatusOK {
		t.Fatalf("escalating = %d %v", code, body)
	}
	if code, body := r.post(r.teacher, map[string]any{"reason": "The topic is finished."}, "end/"); code != http.StatusOK {
		t.Fatalf("ending = %d %v", code, body)
	}
	queue := r.cases(r.head)
	if len(queue) != 1 {
		t.Fatalf("the headteacher's queue after the squad ended = %v", queue)
	}
	if code, body := r.decide(r.head, queue[0].(map[string]any)["id"], "remove", "Spoken with the family."); code != http.StatusOK {
		t.Errorf("deciding it = %d %v", code, body)
	}
}

// A learner's report of what the teacher wrote is not the teacher's to read or decide.
func TestAReportOfATeachersMessageGoesToTheHeadteacher(t *testing.T) {
	r := newRunWorld(t)
	r.openChat()
	_, body := r.post(r.teacher, map[string]any{"text": "That was a lazy answer, Amina."}, "messages/")
	wrote := int64(body["id"].(float64))
	r.report(r.amina, wrote, "My teacher was unkind to me")
	if told, lead := r.w.Notes(r.teacher, "squad_report"), r.w.Notes(r.head, "squad_escalated"); told != 0 || lead != 1 {
		t.Errorf("the teacher has %d notices and the headteacher %d, want 0 and 1", told, lead)
	}
	if mine := r.cases(r.teacher); len(mine) != 0 {
		t.Errorf("the teacher reads the report about them: %v", mine)
	}
	_, list := r.w.Call(r.teacher, http.MethodGet, "/api/v1/class-squads/", nil)
	if n := byID(list["squads"], "id", r.made)["open_cases"]; n != float64(0) {
		t.Errorf("the teacher's list counts %v open cases, want 0", n)
	}
	queue := r.cases(r.head)
	if len(queue) != 1 || queue[0].(map[string]any)["may_decide"] != true {
		t.Fatalf("the headteacher's queue = %v", queue)
	}
	id := queue[0].(map[string]any)["id"]
	if code, _ := r.decide(r.teacher, id, "keep", ""); code != http.StatusNotFound {
		t.Errorf("the teacher decides about their own message = %d, want 404", code)
	}
	if code, body := r.decide(r.head, id, "remove", "Spoken with the teacher."); code != http.StatusOK {
		t.Errorf("the headteacher decides = %d %v", code, body)
	}
	for who, want := range map[int64]bool{r.teacher: false, r.head: true} {
		_, log := r.w.Call(who, http.MethodGet, "/api/v1/class-squads/log/", nil)
		if got := strings.Contains(fmt.Sprint(log["events"]), "Spoken with the teacher."); got != want {
			t.Errorf("the decision in the log of user %d: %v, want %v", who, got, want)
		}
		if got := strings.Contains(fmt.Sprint(r.read(who)["messages"]), "Spoken with the teacher."); got != want {
			t.Errorf("the note on the message as user %d reads it: %v, want %v", who, got, want)
		}
	}
}

// Nobody is told a safeguarding lead knows when the school has none on Maple.
func TestEscalatingWithNobodyToTellSaysSo(t *testing.T) {
	r := newRunWorld(t)
	r.openChat()
	worry := r.sent(r.joel, "I do not want to go home tonight.")
	r.exec(`UPDATE institutions_institutionmembership SET status = 'inactive' WHERE user_id = $1`, r.head)
	code, body := r.post(r.teacher, map[string]any{"note": "He may not be safe."}, "messages/", worry, "/escalate/")
	if code != http.StatusConflict || !strings.Contains(said(body), "headteacher") {
		t.Errorf("escalating with no headteacher = %d %v, want 409 saying who to speak to", code, body)
	}
	if _, there := r.room(r.amina)[fmt.Sprint(worry)]; !there {
		t.Error("the message was hidden although the escalation was refused")
	}
}

// A learner's squad page reports the squad, not one message.
func TestAReportOfTheSquadItselfIsACaseWithoutAMessage(t *testing.T) {
	r := newRunWorld(t)
	r.openChat()
	r.sent(r.joel, "Hello")
	r.report(r.amina, 0, "People are arguing")
	c := r.cases(r.teacher)[0].(map[string]any)
	if c["message_id"] != nil || len(c["thread"].([]any)) != 1 || c["thread"].([]any)[0].(map[string]any)["flagged"] != false {
		t.Fatalf("the case = %v", c)
	}
	if code, body := r.decide(r.teacher, c["id"], "remove", "x"); code != http.StatusBadRequest {
		t.Errorf("removing a message that no report names = %d %v, want 400", code, body)
	}
	if code, body := r.decide(r.teacher, c["id"], "keep", "Spoke with both."); code != http.StatusOK {
		t.Errorf("closing it = %d %v", code, body)
	}
}

// The teacher writes in the squad's room, pins, marks an explanation correct and corrects a mistake.
func TestATeacherGuidesTheSquadsRoom(t *testing.T) {
	r := newRunWorld(t)
	r.openChat()
	mistake := r.sent(r.joel, "Profit is what you sell for.")
	code, body := r.post(r.teacher, map[string]any{"text": "Which costs did you leave out?"}, "messages/")
	if code != http.StatusCreated {
		t.Fatalf("the teacher writes = %d %v", code, body)
	}
	question := int64(body["id"].(float64))
	if code, body := r.post(r.teacher, map[string]any{"text": "Call me on 0772 123 456"}, "messages/"); code != http.StatusBadRequest {
		t.Errorf("a teacher gives a phone number = %d %v, want 400", code, body)
	}
	for _, who := range []int64{r.head, r.amina} {
		if code, _ := r.post(who, map[string]any{"text": "Hello"}, "messages/"); code != http.StatusNotFound {
			t.Errorf("somebody else writes as staff = %d, want 404", code)
		}
	}
	for path, in := range map[string]map[string]any{
		fmt.Sprint("messages/", question, "/pin/"):   {"pinned": true},
		fmt.Sprint("messages/", mistake, "/verify/"): {"verified": true},
	} {
		if code, body := r.post(r.teacher, in, path); code != http.StatusOK {
			t.Errorf("%s = %d %v", path, code, body)
		}
	}
	room := r.room(r.amina)
	if q := room[fmt.Sprint(question)]; q["staff"] != true || q["pinned"] != true {
		t.Errorf("the teacher's question as a learner reads it = %v", q)
	}
	// What was corrected is no longer a verified explanation.
	if code, body := r.post(r.teacher, map[string]any{"text": "Take away the costs first."}, "messages/", mistake, "/correct/"); code != http.StatusOK {
		t.Fatalf("correcting = %d %v", code, body)
	}
	if m := byID(r.read(r.teacher)["messages"], "id", mistake); m["verified"] != false || m["correction"] != "Take away the costs first." {
		t.Errorf("the corrected message = %v", m)
	}
	_, squads := r.w.Call(r.amina, http.MethodGet, "/api/v1/learner/squads/", nil)
	who, _ := room[fmt.Sprint(question)]["who"].(string)
	if person, _ := squads["people"].(map[string]any)[who].(map[string]any); person == nil || person["name"] == "" {
		t.Errorf("a learner is not told who the teacher's message is by: %q", who)
	}
	if code, _ := r.post(r.teacher, map[string]any{"pinned": true}, "messages/", 987654321, "/pin/"); code != http.StatusNotFound {
		t.Error("a message of no squad is pinned")
	}
}

// The room shows its latest messages, however many came before.
func TestTheRoomShowsItsLatestMessages(t *testing.T) {
	r := newRunWorld(t)
	r.openChat()
	r.exec(`INSERT INTO study_squad_messages (squad_id, sender_user_id, sender_key, body) SELECT $1, $2, 'u' || $2::bigint, 'Line ' || n FROM generate_series(1, 130) n`, r.made, r.amina)
	last := r.sent(r.joel, "The latest")
	if _, there := r.room(r.amina)[fmt.Sprint(last)]; !there {
		t.Error("the latest message is not in the room")
	}
}
