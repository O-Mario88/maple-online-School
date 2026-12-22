package messages

import (
	"context"
	"net/http"
	"strconv"
	"testing"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

const threadsURL = "/api/v1/messages/threads/"

type school struct {
	w                                           *testkit.World
	id                                          int64
	teacher, otherTeacher, head, student, other int64
	parent, pendingParent, outsiderParent       int64
}

func newSchool(t *testing.T) school {
	w := testkit.New(t)
	r := chi.NewRouter()
	NewHandler(NewPostgresStore(w.Pool), w.Auth.RequireUser).Mount(r)
	w.Router = r
	s := school{w: w, id: w.School("Messages School")}
	s.teacher = w.Person("teacher", "class_teacher", s.id)
	s.otherTeacher = w.Person("teacher", "subject_teacher", s.id)
	s.head = w.Person("teacher", "headteacher", s.id)
	s.student = w.Person("student", "student", s.id)
	s.other = w.Person("student", "student", s.id)
	s.parent = w.Person("parent", "", 0)
	s.pendingParent = w.Person("parent", "", 0)
	s.outsiderParent = w.Person("parent", "", 0)
	w.LinkParent(s.parent, s.student, "approved")
	w.LinkParent(s.pendingParent, s.student, "pending")
	w.LinkParent(s.outsiderParent, s.other, "approved")
	class := w.Class(s.id, s.teacher)
	w.Enrol(class, s.student)
	return s
}

func (s school) thread(id int64) string { return threadsURL + strconv.FormatInt(id, 10) + "/" }

func TestTeacherAndFamilyTalkAboutALearner(t *testing.T) {
	s := newSchool(t)

	code, th := s.w.Call(s.teacher, http.MethodPost, threadsURL, map[string]any{
		"student": s.student, "subject": "Missed days", "body": "Brian has missed three days. Is all well?",
	})
	if code != http.StatusCreated {
		t.Fatalf("teacher starts: %d %v", code, th)
	}
	id := testkit.ID(th)
	if n := s.w.Notes(s.parent, "message"); n != 1 {
		t.Errorf("the confirmed parent is told: %d", n)
	}
	if n := s.w.Notes(s.pendingParent, "message"); n != 0 {
		t.Errorf("an unconfirmed parent is not: %d", n)
	}

	_, list := s.w.Call(s.parent, http.MethodGet, threadsURL, nil)
	if ids := testkit.IDs(list); len(ids) != 1 || ids[0] != id {
		t.Fatalf("the parent sees the conversation: %v", list)
	}
	if code, res := s.w.Call(s.parent, http.MethodPost, s.thread(id)+"messages/", map[string]any{"body": "Sorry, he was ill. Back Monday."}); code != http.StatusCreated {
		t.Fatalf("parent replies: %d %v", code, res)
	}
	if n := s.w.Notes(s.teacher, "message"); n != 1 {
		t.Errorf("the teacher is told about the reply: %d", n)
	}

	_, full := s.w.Call(s.teacher, http.MethodGet, s.thread(id), nil)
	msgs := full["messages"].([]any)
	if len(msgs) != 2 || msgs[1].(map[string]any)["body"] != "Sorry, he was ill. Back Monday." {
		t.Errorf("both messages, oldest first: %v", msgs)
	}
	if full["can_reply"] != true {
		t.Errorf("the teacher can reply: %v", full["can_reply"])
	}

	// The head can read for safeguarding but not write.
	code, asHead := s.w.Call(s.head, http.MethodGet, s.thread(id), nil)
	if code != http.StatusOK || asHead["can_reply"] != false {
		t.Errorf("head reads, can't reply: %d %v", code, asHead["can_reply"])
	}
	if code, _ := s.w.Call(s.head, http.MethodPost, s.thread(id)+"messages/", map[string]any{"body": "hi"}); code != http.StatusForbidden {
		t.Errorf("head posting: want 403, got %d", code)
	}
	for name, user := range map[string]int64{"another teacher": s.otherTeacher, "unconfirmed parent": s.pendingParent, "another family": s.outsiderParent, "the learner": s.student} {
		if code, _ := s.w.Call(user, http.MethodGet, s.thread(id), nil); code != http.StatusNotFound {
			t.Errorf("%s: want 404, got %d", name, code)
		}
	}
	if code, _ := s.w.Call(s.parent, http.MethodPost, s.thread(id)+"messages/", map[string]any{"body": "   "}); code != http.StatusBadRequest {
		t.Errorf("empty message: %d", code)
	}
}

func TestWhoCanStartAConversation(t *testing.T) {
	s := newSchool(t)
	start := func(user int64, body map[string]any) int {
		code, _ := s.w.Call(user, http.MethodPost, threadsURL, body)
		return code
	}
	cases := []struct {
		name string
		user int64
		body map[string]any
		want int
	}{
		{"parent to their child's teacher", s.parent, map[string]any{"student": s.student, "staff": s.teacher, "subject": "Homework", "body": "Question"}, http.StatusCreated},
		{"parent to the head", s.parent, map[string]any{"student": s.student, "staff": s.head, "subject": "Fees", "body": "Question"}, http.StatusCreated},
		{"parent to a teacher who doesn't teach their child", s.parent, map[string]any{"student": s.student, "staff": s.otherTeacher, "subject": "x", "body": "y"}, http.StatusBadRequest},
		{"parent without naming staff", s.parent, map[string]any{"student": s.student, "subject": "x", "body": "y"}, http.StatusBadRequest},
		{"unconfirmed parent", s.pendingParent, map[string]any{"student": s.student, "staff": s.teacher, "subject": "x", "body": "y"}, http.StatusNotFound},
		{"teacher who doesn't teach the learner", s.otherTeacher, map[string]any{"student": s.student, "subject": "x", "body": "y"}, http.StatusNotFound},
		{"the head about any learner at the school", s.head, map[string]any{"student": s.other, "subject": "Welcome", "body": "Hello"}, http.StatusCreated},
		{"no subject", s.teacher, map[string]any{"student": s.student, "subject": " ", "body": "y"}, http.StatusBadRequest},
	}
	for _, c := range cases {
		if got := start(c.user, c.body); got != c.want {
			t.Errorf("%s: want %d, got %d", c.name, c.want, got)
		}
	}
}

func TestParentsSeeWhoTheyCanWriteTo(t *testing.T) {
	s := newSchool(t)
	url := "/api/v1/messages/contacts/?student=" + strconv.FormatInt(s.student, 10)
	code, body := s.w.Call(s.parent, http.MethodGet, url, nil)
	if code != http.StatusOK {
		t.Fatalf("contacts: %d %v", code, body)
	}
	var ids []int64
	for _, c := range body["results"].([]any) {
		ids = append(ids, int64(c.(map[string]any)["id"].(float64)))
	}
	if len(ids) != 2 || !testkit.Contains(ids, s.teacher) || !testkit.Contains(ids, s.head) || testkit.Contains(ids, s.otherTeacher) {
		t.Errorf("the class teacher and the head, not other staff: %v", ids)
	}
	if code, _ := s.w.Call(s.pendingParent, http.MethodGet, url, nil); code != http.StatusNotFound {
		t.Errorf("unconfirmed parent: want 404, got %d", code)
	}
}

// Staff who leave the school lose access to its families' conversations.
func TestStaffWhoLeaveLoseAccess(t *testing.T) {
	s := newSchool(t)
	code, th := s.w.Call(s.teacher, http.MethodPost, threadsURL, map[string]any{"student": s.student, "subject": "Hello", "body": "Hi"})
	if code != http.StatusCreated {
		t.Fatalf("start: %d %v", code, th)
	}
	if _, err := s.w.Pool.Exec(context.Background(), `UPDATE institutions_institutionmembership SET status = 'suspended' WHERE user_id = $1`, s.teacher); err != nil {
		t.Fatal(err)
	}
	if code, _ := s.w.Call(s.teacher, http.MethodGet, s.thread(testkit.ID(th)), nil); code != http.StatusNotFound {
		t.Errorf("a suspended teacher can't read it: %d", code)
	}
	if _, list := s.w.Call(s.teacher, http.MethodGet, threadsURL, nil); len(testkit.IDs(list)) != 0 {
		t.Errorf("or list it: %v", list)
	}
}

func TestThreadCategoryStateAndTeacherRecipients(t *testing.T) {
	s := newSchool(t)

	// Teacher lists students they can message.
	code, recs := s.w.Call(s.teacher, http.MethodGet, "/api/v1/messages/recipients/", nil)
	if code != http.StatusOK {
		t.Fatalf("recipients: %d %v", code, recs)
	}
	rlist := recs["results"].([]any)
	if len(rlist) != 1 || int64(rlist[0].(map[string]any)["id"].(float64)) != s.student {
		t.Fatalf("teacher should see only enrolled student: %v", rlist)
	}

	// Teacher starts an events thread.
	code, th := s.w.Call(s.teacher, http.MethodPost, threadsURL, map[string]any{
		"student": s.student, "subject": "Parent-Teacher Conference", "category": "events", "body": "Would Thursday 4 PM work?",
	})
	if code != http.StatusCreated {
		t.Fatalf("start events thread: %d %v", code, th)
	}
	if th["category"] != "events" {
		t.Errorf("want category events, got %v", th["category"])
	}
	id := testkit.ID(th)

	// Teacher stars and archives the thread; state persists on list.
	code, st := s.w.Call(s.teacher, http.MethodPatch, s.thread(id)+"state/", map[string]any{
		"starred": true, "archived": true,
	})
	if code != http.StatusOK || st["starred"] != true || st["archived"] != true {
		t.Fatalf("patch state: %d %v", code, st)
	}

	_, list := s.w.Call(s.teacher, http.MethodGet, threadsURL, nil)
	item := list["results"].([]any)[0].(map[string]any)
	if item["starred"] != true || item["archived"] != true || item["category"] != "events" {
		t.Errorf("list should reflect persisted state: %v", item)
	}

	// Outsider cannot patch state.
	if code, _ := s.w.Call(s.otherTeacher, http.MethodPatch, s.thread(id)+"state/", map[string]any{"starred": true}); code != http.StatusNotFound {
		t.Errorf("outsider patch state: want 404, got %d", code)
	}
}

// Audit D-32: someone who holds two leader roles at the school (deputy and director of studies) is one contact,
// named by the senior role.
func TestAContactWithTwoRolesIsListedOnce(t *testing.T) {
	s := newSchool(t)
	deputy := s.w.Person("teacher", "deputy", s.id)
	if _, err := s.w.Pool.Exec(context.Background(), `INSERT INTO institutions_institutionmembership (user_id, institution_id, role, status, joined_at)
		VALUES ($1, $2, 'dos', 'active', now())`, deputy, s.id); err != nil {
		t.Fatal(err)
	}
	_, body := s.w.Call(s.parent, http.MethodGet, "/api/v1/messages/contacts/?student="+strconv.FormatInt(s.student, 10), nil)
	var roles []string
	for _, c := range body["results"].([]any) {
		if m := c.(map[string]any); int64(m["id"].(float64)) == deputy {
			roles = append(roles, m["role"].(string))
		}
	}
	if len(roles) != 1 || roles[0] != "deputy" {
		t.Errorf("the deputy who is also DOS: %v, want listed once as deputy", roles)
	}
}
