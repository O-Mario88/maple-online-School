package messages

import (
	"context"
	"net/http"
	"strconv"
	"testing"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

// Messages from a teacher's page (Edwin, 18 Dec 2026): a learner, or a parent about their child, writes to the
// teacher. Every parent linked to the learner reads the whole conversation without having to confirm first, and
// every message passes the squad chat's safety check.
func TestALearnerMessagesATeacherFromTheirPage(t *testing.T) {
	w := testkit.New(t)
	ctx := context.Background()
	r := chi.NewRouter()
	NewHandler(NewPostgresStore(w.Pool), w.Auth.RequireUser).Mount(r)
	w.Router = r
	teacher := w.Person("teacher", "", 0)
	learner := w.Person("student", "", 0)
	pending := w.Person("parent", "", 0)
	revoked := w.Person("parent", "", 0)
	stranger := w.Person("parent", "", 0)
	otherTeacher := w.Person("teacher", "", 0)
	w.LinkParent(pending, learner, "pending")
	w.LinkParent(revoked, learner, "revoked")
	// A linked parent who switched teachers' messages off in Settings reads the conversation and is not told of it.
	quiet := w.Person("parent", "", 0)
	w.LinkParent(quiet, learner, "approved")
	if _, err := w.Pool.Exec(ctx, `INSERT INTO parent_portal_preferences (user_id, alert_messages) VALUES ($1, false)`, quiet); err != nil {
		t.Fatal(err)
	}
	if _, err := w.Pool.Exec(ctx, `INSERT INTO teacher_storefronts (user_id, handle, title) VALUES ($1, 'ms-direct', 'Teacher')`, teacher); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _, _ = w.Pool.Exec(ctx, `DELETE FROM teacher_storefronts WHERE user_id = $1`, teacher) })
	page := "/api/v1/storefronts/ms-direct/messages/"

	if code, res := w.Call(learner, http.MethodPost, page, map[string]any{"body": "Call me on 0772 123 456"}); code != http.StatusBadRequest ||
		res["detail"] != "Phone numbers and email addresses are hidden to keep everyone safe." {
		t.Errorf("contact details are held back: %d %v", code, res)
	}
	if code, _ := w.Call(teacher, http.MethodPost, page, map[string]any{"body": "Hello"}); code != http.StatusBadRequest {
		t.Errorf("a teacher doesn't message their own page: %d", code)
	}
	if code, _ := w.Call(learner, http.MethodPost, "/api/v1/storefronts/nobody-here/messages/", map[string]any{"body": "Hi"}); code != http.StatusNotFound {
		t.Errorf("no such teacher: %d", code)
	}

	code, res := w.Call(learner, http.MethodPost, page, map[string]any{"body": "Can you help me with fractions?"})
	if code != http.StatusCreated {
		t.Fatalf("the learner writes: %d %v", code, res)
	}
	id := testkit.ID(res)
	thread := threadsURL + strconv.FormatInt(id, 10) + "/"
	if w.Notes(teacher, "message") != 1 || w.Notes(pending, "message") != 1 || w.Notes(revoked, "message") != 0 {
		t.Error("the teacher and the learner's linked parents are told")
	}

	if n := w.Notes(quiet, "message"); n != 0 {
		t.Errorf("a parent who takes no messages was told %d times", n)
	}

	for name, who := range map[string]int64{"teacher": teacher, "learner": learner, "unconfirmed parent": pending, "quiet parent": quiet} {
		code, th := w.Call(who, http.MethodGet, thread, nil)
		if code != http.StatusOK || len(th["messages"].([]any)) != 1 {
			t.Errorf("the %s reads the conversation: %d %v", name, code, th)
		}
		_, list := w.Call(who, http.MethodGet, threadsURL, nil)
		if list["count"] != float64(1) {
			t.Errorf("the %s lists it: %v", name, list)
		}
	}
	for name, who := range map[string]int64{"revoked parent": revoked, "stranger": stranger, "other teacher": otherTeacher} {
		if code, _ := w.Call(who, http.MethodGet, thread, nil); code != http.StatusNotFound {
			t.Errorf("the %s can't read it: %d", name, code)
		}
	}

	if code, res := w.Call(teacher, http.MethodPost, thread+"messages/", map[string]any{"body": "See www.example.com"}); code != http.StatusBadRequest {
		t.Errorf("a reply passes the safety check too: %d %v", code, res)
	}
	if code, res := w.Call(teacher, http.MethodPost, thread+"messages/", map[string]any{"body": "Yes, book a time on my page."}); code != http.StatusCreated {
		t.Fatalf("the teacher replies: %d %v", code, res)
	}
	if w.Notes(learner, "message") != 1 || w.Notes(pending, "message") != 2 {
		t.Error("the teacher's reply reaches the learner and the parent")
	}
	// The parent reads their child's conversation, so the notice doesn't say it was written to them.
	named := func(who int64) (name string) {
		if err := w.Pool.QueryRow(t.Context(), `SELECT full_name FROM accounts_user WHERE id = $1`, who).Scan(&name); err != nil {
			t.Fatal(err)
		}
		return name
	}
	told := func(who int64, want string) {
		t.Helper()
		var got string
		if err := w.Pool.QueryRow(t.Context(), `SELECT title FROM inbox_notifications WHERE user_id = $1 AND kind = 'message' ORDER BY id DESC LIMIT 1`, who).Scan(&got); err != nil || got != want {
			t.Errorf("told %q, want %q (%v)", got, want, err)
		}
	}
	told(learner, named(teacher)+" wrote to you on Maple")
	told(pending, named(teacher)+" wrote in "+named(learner)+"’s messages on Maple")

	code, again := w.Call(pending, http.MethodPost, page, map[string]any{"body": "Thank you, we will book on Saturday."})
	if code != http.StatusCreated || testkit.ID(again) != id {
		t.Fatalf("the parent writes into the same conversation about their child: %d %v", code, again)
	}
	told(teacher, named(pending)+" wrote to you on Maple")
	told(learner, named(pending)+" wrote to "+named(teacher)+" on Maple")
	_, th := w.Call(learner, http.MethodGet, thread, nil)
	if len(th["messages"].([]any)) != 3 {
		t.Errorf("the learner sees everything said: %v", th)
	}

	// Anyone signed in may write: another teacher's message starts their own conversation, which the learner's
	// family doesn't see.
	code, own := w.Call(otherTeacher, http.MethodPost, page, map[string]any{"body": "Could we share a class?"})
	if code != http.StatusCreated || testkit.ID(own) == id {
		t.Errorf("another adult writes in a conversation of their own: %d %v", code, own)
	}
	if _, list := w.Call(pending, http.MethodGet, threadsURL, nil); list["count"] != float64(1) {
		t.Errorf("the parent doesn't see it: %v", list)
	}

	// A parent of two says which child the message is about.
	second := w.Person("student", "", 0)
	w.LinkParent(pending, second, "pending")
	if code, res := w.Call(pending, http.MethodPost, page, map[string]any{"body": "And my son?"}); code != http.StatusBadRequest ||
		res["code"] != "which_child" || len(res["children"].([]any)) != 2 {
		t.Errorf("which child, with the two to choose from: %d %v", code, res)
	}
	if code, res := w.Call(pending, http.MethodPost, page, map[string]any{"body": "And my son?", "student": stranger}); code != http.StatusBadRequest {
		t.Errorf("only their own child: %d %v", code, res)
	}
	code, son := w.Call(pending, http.MethodPost, page, map[string]any{"body": "And my son?", "student": second})
	if code != http.StatusCreated || testkit.ID(son) == id {
		t.Errorf("a conversation about the second child: %d %v", code, son)
	}
}

// A parent or guardian who switched "Message teachers" off on /consent (Edwin, 23 Dec 2026): the learner can't write
// to a teacher, from a teacher's page or in a conversation they already have, until it is on again.
func TestALearnerWhoseGuardianTurnedMessagingOffCantWriteToTeachers(t *testing.T) {
	w := testkit.New(t)
	ctx := context.Background()
	r := chi.NewRouter()
	NewHandler(NewPostgresStore(w.Pool), w.Auth.RequireUser).Mount(r)
	w.Router = r
	teacher := w.Person("teacher", "", 0)
	learner := w.Person("student", "", 0)
	if _, err := w.Pool.Exec(ctx, `INSERT INTO teacher_storefronts (user_id, handle, title) VALUES ($1, 'ms-guarded', 'Teacher')`, teacher); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _, _ = w.Pool.Exec(ctx, `DELETE FROM teacher_storefronts WHERE user_id = $1`, teacher) })
	page := "/api/v1/storefronts/ms-guarded/messages/"

	code, res := w.Call(learner, http.MethodPost, page, map[string]any{"body": "Can you help me with fractions?"})
	if code != http.StatusCreated {
		t.Fatalf("the learner writes while messaging is allowed: %d %v", code, res)
	}
	thread := threadsURL + strconv.FormatInt(testkit.ID(res), 10) + "/messages/"

	if _, err := w.Pool.Exec(ctx, `INSERT INTO guardian_permissions (learner_id, video_off, message_teachers, leaderboards) VALUES ($1, true, false, false)`, learner); err != nil {
		t.Fatal(err)
	}
	for name, path := range map[string]string{"a teacher's page": page, "an existing conversation": thread} {
		if code, res := w.Call(learner, http.MethodPost, path, map[string]any{"body": "One more question"}); code != http.StatusForbidden || res["code"] != "messaging_off" {
			t.Errorf("%s: want 403 messaging_off, got %d %v", name, code, res)
		}
	}
	if code, res := w.Call(teacher, http.MethodPost, thread, map[string]any{"body": "Here is the worked example."}); code != http.StatusCreated {
		t.Errorf("the teacher still writes to the learner: %d %v", code, res)
	}
}
