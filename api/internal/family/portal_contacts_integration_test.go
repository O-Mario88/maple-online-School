package family

import (
	"context"
	"fmt"
	"net/http"
	"strings"
	"testing"
)

// Acceptance audit A26: the parent's New Message had nobody to choose until a teacher had written first.
func TestAParentStartsAConversationWithTheirChildsTeacher(t *testing.T) {
	f := newFamilies(t)
	ctx := context.Background()
	class := f.w.Class(f.school, f.teacher)
	f.w.Enrol(class, f.student)
	t.Cleanup(func() {
		_, _ = f.w.Pool.Exec(ctx, `DELETE FROM parent_teacher_meetings WHERE parent_user_id = $1`, f.parent)
		_, _ = f.w.Pool.Exec(ctx, `DELETE FROM msg_threads WHERE student_id = $1`, f.student)
	})
	contacts := func(user int64) []any {
		_, page := f.w.Call(user, http.MethodGet, messagesURL, nil)
		return page["contacts"].([]any)
	}
	key := newKey(f.teacher, f.student)
	write := func(user int64, key, text string) (int, map[string]any) {
		return f.w.Call(user, http.MethodPost, messagesURL+"threads/"+key+"/messages/", map[string]any{"text": text})
	}

	if got := contacts(f.parent); len(got) != 0 {
		t.Errorf("before the school approves the link: %v", got)
	}
	if code, _ := write(f.parent, key, "Hello"); code != http.StatusNotFound {
		t.Errorf("a parent not approved yet writes: %d", code)
	}
	if code, _ := f.decide(f.registrar, f.link, "approve"); code != http.StatusOK {
		t.Fatal("approve the link")
	}
	got := contacts(f.parent)
	if len(got) != 2 {
		t.Fatalf("the child's teacher, then the head: %v", got)
	}
	first, second := got[0].(map[string]any), got[1].(map[string]any)
	if first["thread"] != key || first["teaches"] != true || first["detail"] != "Class teacher" || !strings.HasPrefix(first["school"].(string), "Family School") {
		t.Errorf("the teacher: %v", first)
	}
	if second["thread"] != newKey(f.head, f.student) || second["teaches"] != false || second["detail"] != "Head teacher" {
		t.Errorf("the head: %v", second)
	}
	if n := f.id(t, `SELECT count(*) FROM msg_threads WHERE student_id = $1`, f.student); n != 0 {
		t.Errorf("nothing starts until the parent writes: %d", n)
	}

	for name, k := range map[string]string{"another school's head": newKey(f.otherHead, f.student), "another family's child": newKey(f.teacher, f.kid2), "no such key": "new-x-1"} {
		if code, _ := write(f.parent, k, "Hello"); code != http.StatusNotFound {
			t.Errorf("%s: %d", name, code)
		}
	}
	if code, _ := write(f.outsiderParent, key, "Hello"); code != http.StatusNotFound {
		t.Errorf("somebody else's parent: %d", code)
	}

	code, sent := write(f.parent, key, "May we talk about fractions?")
	if code != http.StatusCreated || sent["text"] != "May we talk about fractions?" || sent["thread"] == nil {
		t.Fatalf("the first message: %d %v", code, sent)
	}
	thread := sent["thread"].(string)
	if f.w.Notes(f.teacher, "message") != 1 {
		t.Error("the teacher is told")
	}
	_, page := f.w.Call(f.parent, http.MethodGet, messagesURL, nil)
	if c := page["contacts"].([]any)[0].(map[string]any); c["thread"] != thread {
		t.Errorf("choosing the teacher again opens the same conversation: %v", c)
	}
	if msgs, _ := page["messages_by_thread"].(map[string]any)[thread].([]any); len(msgs) != 1 {
		t.Errorf("the conversation: %v", msgs)
	}
}

func TestAParentAsksATeacherWhoHasNotWrittenForAMeeting(t *testing.T) {
	f := newFamilies(t)
	ctx := context.Background()
	f.w.Enrol(f.w.Class(f.school, f.teacher), f.student)
	t.Cleanup(func() {
		_, _ = f.w.Pool.Exec(ctx, `DELETE FROM parent_teacher_meetings WHERE parent_user_id = $1`, f.parent)
		_, _ = f.w.Pool.Exec(ctx, `DELETE FROM msg_threads WHERE student_id = $1`, f.student)
	})
	if code, _ := f.decide(f.registrar, f.link, "approve"); code != http.StatusOK {
		t.Fatal("approve the link")
	}
	_, page := f.w.Call(f.parent, http.MethodGet, messagesURL, nil)
	teachers := page["teachers"].([]any)
	if len(teachers) != 1 {
		t.Fatalf("the teachers the parent can meet: %v", teachers)
	}
	name := teachers[0].(map[string]any)["name"]
	code, m := f.w.Call(f.parent, http.MethodPost, messagesURL+"meetings/", map[string]any{"teacher": name, "when": "Tue, 5 Jan 2027 • 3:00 PM"})
	if code != http.StatusCreated || m["status"] != "Requested" {
		t.Fatalf("ask for a meeting: %d %v", code, m)
	}
	if n := f.id(t, `SELECT count(*) FROM msg_messages m JOIN msg_threads t ON t.id = m.thread_id WHERE t.staff_id = $1 AND m.body LIKE 'Meeting request:%'`, f.teacher); n != 1 {
		t.Errorf("the teacher reads the request: %s", fmt.Sprint(n))
	}
}
