package family

import (
	"context"
	"net/http"
	"strconv"
	"testing"
)

// Edwin, 18 Dec 2026: parents needn't confirm, but they see every message between their children and teachers.
// A child's conversations from teachers' pages sit in the parent's Messages beside the school's, and the parent
// writes in them too.
func TestParentsReadTheirChildsTeacherConversations(t *testing.T) {
	f := newFamilies(t)
	ctx := context.Background()
	var id int64
	if err := f.w.Pool.QueryRow(ctx, `INSERT INTO msg_threads (kind, student_id, staff_id, subject, category, created_by)
		VALUES ('direct', $1, $2, 'Message from the page', 'academic', $1) RETURNING id`, f.student, f.teacher).Scan(&id); err != nil {
		t.Fatal(err)
	}
	if _, err := f.w.Pool.Exec(ctx, `INSERT INTO msg_messages (thread_id, author_id, body, created_at)
		VALUES ($1, $2, 'Can you help me with fractions?', now() - interval '2 minutes'),
		       ($1, $3, 'Yes, book a time on my page.', now() - interval '1 minute')`, id, f.student, f.teacher); err != nil {
		t.Fatal(err)
	}
	key := "dm-" + strconv.FormatInt(id, 10)

	code, body := f.w.Call(f.parent, http.MethodGet, messagesURL, nil)
	if code != http.StatusOK {
		t.Fatalf("messages: %d %v", code, body)
	}
	var thread map[string]any
	for _, th := range body["threads"].([]any) {
		if th.(map[string]any)["id"] == key {
			thread = th.(map[string]any)
		}
	}
	if thread == nil || thread["kind"] != "teacher" || thread["preview_long"] != "Yes, book a time on my page." || thread["unread"] != float64(2) {
		t.Fatalf("the child's conversation is listed: %v", body["threads"])
	}
	msgs := body["messages_by_thread"].(map[string]any)[key].([]any)
	if len(msgs) != 2 || msgs[0].(map[string]any)["from"] != "child" || msgs[0].(map[string]any)["by"] == "" ||
		msgs[1].(map[string]any)["from"] != "teacher" {
		t.Errorf("the child's and the teacher's messages: %v", msgs)
	}
	if _, other := f.w.Call(f.outsiderParent, http.MethodGet, messagesURL, nil); len(other["messages_by_thread"].(map[string]any)) != 0 {
		t.Errorf("another parent doesn't see it: %v", other)
	}

	unread := func() any {
		_, frame := f.w.Call(f.parent, http.MethodGet, frameURL, nil)
		return frame["me"].(map[string]any)["unread_messages"]
	}
	if n := unread(); n != float64(2) {
		t.Errorf("the top bar counts them too: %v", n)
	}

	send := messagesURL + "threads/" + key + "/messages/"
	if code, res := f.w.Call(f.parent, http.MethodPost, send, map[string]any{"text": "Ring me on 0772 123 456"}); code != http.StatusBadRequest {
		t.Errorf("the safety check: %d %v", code, res)
	}
	if code, _ := f.w.Call(f.outsiderParent, http.MethodPost, send, map[string]any{"text": "Hi"}); code != http.StatusNotFound {
		t.Errorf("another parent can't write in it: %d", code)
	}
	code, sent := f.w.Call(f.parent, http.MethodPost, send, map[string]any{"text": "Thank you, we will book Saturday."})
	if code != http.StatusCreated || sent["from"] != "me" {
		t.Fatalf("the parent writes: %d %v", code, sent)
	}
	var n int
	_ = f.w.Pool.QueryRow(ctx, `SELECT count(*) FROM msg_messages WHERE thread_id = $1`, id).Scan(&n)
	if n != 3 {
		t.Errorf("the parent's message joins the conversation: %d", n)
	}
	if code, _ := f.w.Call(f.parent, http.MethodPost, messagesURL+"threads/"+key+"/read/", nil); code != http.StatusOK {
		t.Errorf("mark read: %d", code)
	}
	if n := unread(); n != float64(0) {
		t.Errorf("nothing is left to read: %v", n)
	}
	_, body = f.w.Call(f.parent, http.MethodGet, messagesURL, nil)
	for _, th := range body["threads"].([]any) {
		if th.(map[string]any)["id"] == key && th.(map[string]any)["unread"] != float64(0) {
			t.Errorf("read: %v", th)
		}
	}
}
