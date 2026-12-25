package family

import (
	"net/http"
	"testing"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/messages"
)

// listed is the conversation about subject in the parent's Messages, or nil.
func (f families) listed(t *testing.T, parent int64, subject string) map[string]any {
	t.Helper()
	code, body := f.w.Call(parent, http.MethodGet, messagesURL, nil)
	if code != http.StatusOK {
		t.Fatalf("messages: %d %v", code, body)
	}
	for _, th := range body["threads"].([]any) {
		if m := th.(map[string]any); m["topic"] == subject {
			return m
		}
	}
	return nil
}

// A teacher who writes to a learner's family from their own Messages page is answered from the parent's: the
// conversation is in the parent's list with what is unread, and the reply reaches the teacher.
func TestAParentSeesAndAnswersWhatTheChildsTeacherWrote(t *testing.T) {
	f := newFamilies(t)
	const threads = "/api/v1/messages/threads/"
	messages.NewHandler(messages.NewPostgresStore(f.w.Pool), f.w.Auth.RequireUser).Mount(f.w.Router.(chi.Router))
	class := f.w.Class(f.school, f.teacher)
	f.w.Enrol(class, f.student)
	if code, _ := f.decide(f.registrar, f.link, "approve"); code != http.StatusOK {
		t.Fatalf("approve the link: %d", code)
	}
	code, started := f.w.Call(f.teacher, http.MethodPost, threads, map[string]any{
		"student": f.student, "subject": "Fractions at home", "body": "Could she explain one to you this week?",
	})
	if code != http.StatusCreated {
		t.Fatalf("the teacher writes: %d %v", code, started)
	}

	got := f.listed(t, f.parent, "Fractions at home")
	if got == nil || got["kind"] != "teacher" || got["unread"] != float64(1) || got["child"] == "" ||
		got["preview_long"] != "Could she explain one to you this week?" {
		t.Fatalf("the teacher's message is in the parent's list: %v", got)
	}
	if other := f.listed(t, f.outsiderParent, "Fractions at home"); other != nil {
		t.Errorf("another family sees it: %v", other)
	}
	_, frame := f.w.Call(f.parent, http.MethodGet, frameURL, nil)
	if n := frame["me"].(map[string]any)["unread_messages"]; n != float64(1) {
		t.Errorf("the top bar counts it: %v", n)
	}

	key := got["id"].(string)
	if code, sent := f.w.Call(f.parent, http.MethodPost, messagesURL+"threads/"+key+"/messages/", map[string]any{"text": "She did, with the oranges."}); code != http.StatusCreated {
		t.Fatalf("the parent answers: %d %v", code, sent)
	}
	_, list := f.w.Call(f.teacher, http.MethodGet, threads, nil)
	last := list["results"].([]any)[0].(map[string]any)
	if last["last_body"] != "She did, with the oranges." || last["unread"] != true {
		t.Errorf("the answer reaches the teacher: %v", last)
	}

	if _, err := f.w.Pool.Exec(t.Context(), `UPDATE parent_portal_parentstudentlink SET consent_status = 'revoked' WHERE id = $1`, f.link); err != nil {
		t.Fatal(err)
	}
	if after := f.listed(t, f.parent, "Fractions at home"); after != nil {
		t.Errorf("a parent whose link has ended still sees it: %v", after)
	}
}
