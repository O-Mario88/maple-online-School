package command_test

import (
	"context"
	"fmt"
	"net/http"
	"testing"
	"time"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

const (
	commsPath        = "/api/v1/command/communications/"
	commsMessages    = commsPath + "messages/"
	commsThreadsPath = commsPath + "threads/"
)

// commsThread stores a conversation that last moved at a moment, with two messages, and answers its ref and the
// first message's id.
func commsThread(t *testing.T, w *testkit.World, at time.Time, unread, mentions int) (string, int64) {
	t.Helper()
	ref := fmt.Sprintf("t-test-%d", hubRef())
	sample(t, w, `INSERT INTO command_comms_threads (ref, name, kind, sub, icon, tone, created_at, created_by, unread, mentions, preview, last_at)
		VALUES ($1, 'Green Valley Academy', 'School', 'School · 6 members', 'people', 'blue', $2::timestamptz - interval '16 days', 'Mary N.', $3, $4,
			'Mary: Please review the new lesson plan...', $2)`,
		`DELETE FROM command_comms_threads WHERE ref = $1 AND $2::timestamptz IS NOT NULL AND $3::int >= 0 AND $4::int >= 0`, ref, at, unread, mentions)
	var id, first int64
	if err := w.Pool.QueryRow(t.Context(), `SELECT id FROM command_comms_threads WHERE ref = $1`, ref).Scan(&id); err != nil {
		t.Fatal(err)
	}
	if err := w.Pool.QueryRow(t.Context(), `INSERT INTO command_comms_messages (thread_id, at, by_name, body, file_name, file_size)
		VALUES ($1, $2::timestamptz - interval '72 minutes', 'Mary N.', 'Please review the updated plan.', 'P5_Plan.pdf', '2.4 MB') RETURNING id`, id, at).Scan(&first); err != nil {
		t.Fatal(err)
	}
	for _, stmt := range []string{
		`INSERT INTO command_comms_messages (thread_id, at, by_name, body) VALUES ($1, $2::timestamptz - interval '6 minutes', 'Grace Nanyonga', 'Looks great!')`,
		`INSERT INTO command_comms_participants (thread_id, position, name, role, online) SELECT $1, 1, 'Mary N.', 'Global Administrator', $2::timestamptz IS NOT NULL`,
		`INSERT INTO command_comms_files (thread_id, position, name, size, kind, shared_on) VALUES ($1, 1, 'P5_Plan.pdf', '2.4 MB', 'pdf', ($2::timestamptz AT TIME ZONE 'Africa/Kampala')::date)`,
		`INSERT INTO command_comms_links (thread_id, position, url) SELECT $1, 1, 'maple.school/live/p5-maths-review' WHERE $2::timestamptz IS NOT NULL`,
	} {
		if _, err := w.Pool.Exec(t.Context(), stmt, id, at); err != nil {
			t.Fatal(err)
		}
	}
	for _, who := range []string{"a0", "a1"} {
		if _, err := w.Pool.Exec(t.Context(), `INSERT INTO command_comms_reactions (message_id, emoji, who) VALUES ($1, '👍', $2)`, first, who); err != nil {
			t.Fatal(err)
		}
	}
	return ref, first
}

func threadByRef(page map[string]any, ref string) map[string]any {
	for _, x := range page["threads"].([]any) {
		if r := x.(map[string]any); r["ref"] == ref {
			return r
		}
	}
	return nil
}

// forgetThread removes a conversation the test started.
func forgetThread(t *testing.T, w *testkit.World, ref any) {
	t.Cleanup(func() {
		_, _ = w.Pool.Exec(context.Background(), `DELETE FROM command_comms_threads WHERE ref = $1`, ref)
	})
}

func TestTheInboxCountsItsConversationsWithWhatWasBroughtForward(t *testing.T) {
	w := commandWorld(t)
	admin := w.Person("admin", "", 0)
	ref, _ := commsThread(t, w, securityDay, 3, 1)
	commsThread(t, w, securityDay.AddDate(0, -2, 0), 0, 0)
	keepForwardOn(t, w, "comms", "messages", 12838)
	keepForwardOn(t, w, "comms", "pending", 186)
	keepForwardOn(t, w, "comms", "reach", 42560)
	keepForwardOn(t, w, "comms", "change:messages", 28)
	keepForwardOn(t, w, "comms", "tab:all", 1246)

	page := auditPage(t, w, admin, http.MethodGet, commsMessages+"?from=2099-05-01&to=2099-05-31", nil)
	figures, changes, tabs := page["figures"].(map[string]any), page["changes"].(map[string]any), page["tabs"].(map[string]any)
	if figures["messages"] != float64(12840) || figures["conversations"] != float64(1) || figures["pending"] != float64(187) || figures["reach"] != float64(42560) {
		t.Errorf("figures %v; want May's 2 messages and the one unread conversation on top of what was brought forward", figures)
	}
	if changes["messages"] != float64(28) || tabs["all"] != float64(1248) || tabs["unread"] != float64(1) || tabs["mentions"] != float64(1) {
		t.Errorf("changes %v, tabs %v", changes, tabs)
	}
	th := threadByRef(page, ref)
	if th == nil || th["unread"] != float64(3) || th["muted"] != false || th["created_by"] != "Mary N." {
		t.Fatalf("thread %v", th)
	}
	msgs := th["messages"].([]any)
	first := msgs[0].(map[string]any)
	reacted := first["reactions"].([]any)[0].(map[string]any)
	if len(msgs) != 2 || first["file"].(map[string]any)["name"] != "P5_Plan.pdf" || reacted["emoji"] != "👍" || len(reacted["who"].([]any)) != 2 {
		t.Errorf("messages %v; want both, the first with its file and two thumbs up", msgs)
	}
	file := th["files"].([]any)[0].(map[string]any)
	if file["shared_on"] != "2099-05-20" || th["links"].([]any)[0] != "maple.school/live/p5-maths-review" || len(th["participants"].([]any)) != 1 {
		t.Errorf("shared %v %v %v", th["files"], th["links"], th["participants"])
	}
}

func TestAConversationIsStartedWrittenInAndReactedToOnce(t *testing.T) {
	w := commandWorld(t)
	admin := w.Person("admin", "", 0)
	var me string
	if err := w.Pool.QueryRow(t.Context(), `SELECT full_name FROM accounts_user WHERE id = $1`, admin).Scan(&me); err != nil {
		t.Fatal(err)
	}

	code, started := w.Call(admin, http.MethodPost, commsThreadsPath, map[string]any{"text": "Hope International: the Term 3 timetable is ready"})
	if code != http.StatusOK || started["ref"] == nil {
		t.Fatalf("start: %d %v", code, started)
	}
	ref := started["ref"].(string)
	forgetThread(t, w, ref)
	if code, out := w.Call(admin, http.MethodPost, commsThreadsPath, map[string]any{"text": "  "}); code != http.StatusBadRequest {
		t.Errorf("an empty conversation: %d %v", code, out)
	}

	path := commsThreadsPath + ref + "/"
	if code, out := w.Call(admin, http.MethodPost, path+"messages/", map[string]any{"body": " \n "}); code != http.StatusBadRequest || out["code"] != "invalid" {
		t.Errorf("an empty message: %d %v", code, out)
	}
	if code, out := w.Call(admin, http.MethodPost, path+"messages/", map[string]any{"body": "Thanks @Grace, sharing it today."}); code != http.StatusOK {
		t.Fatalf("write: %d %v", code, out)
	}
	if code, _ := w.Call(admin, http.MethodPost, commsThreadsPath+"nope/messages/", map[string]any{"body": "Hello"}); code != http.StatusNotFound {
		t.Errorf("a conversation that isn't there: %d", code)
	}

	th := threadByRef(auditPage(t, w, admin, http.MethodGet, commsMessages, nil), ref)
	msgs := th["messages"].([]any)
	last := msgs[len(msgs)-1].(map[string]any)
	if th["name"] != "Hope International" || th["kind"] != "Internal" || th["created_by"] != me || len(msgs) != 2 {
		t.Fatalf("thread %v", th)
	}
	if last["by"] != me || last["mentions"].([]any)[0] != "Grace" || th["preview"] != fmt.Sprintf("%s: Thanks @Grace, sharing it today.", firstName(me)) {
		t.Errorf("last message %v, preview %v", last, th["preview"])
	}

	id := last["id"]
	react := func(emoji string, message any) (int, map[string]any) {
		return w.Call(admin, http.MethodPost, path+"reactions/", map[string]any{"message": message, "emoji": emoji})
	}
	if code, out := react("👍", id); code != http.StatusOK || out["reacted"] != true {
		t.Errorf("react: %d %v", code, out)
	}
	if code, out := react("👍", id); code != http.StatusOK || out["reacted"] != false {
		t.Errorf("a second thumbs up takes it back: %d %v", code, out)
	}
	if code, _ := react("🔥", id); code != http.StatusBadRequest {
		t.Errorf("an unknown reaction: %d", code)
	}
	_, other := commsThread(t, w, securityDay, 0, 0)
	if code, _ := react("👍", other); code != http.StatusNotFound {
		t.Errorf("a message from another conversation: %d", code)
	}
}

func TestAConversationIsReadArchivedMutedForOneAdminAndPlannedFrom(t *testing.T) {
	w := commandWorld(t)
	admin := w.Person("admin", "", 0)
	colleague := w.Person("admin", "", 0)
	ref, _ := commsThread(t, w, securityDay, 3, 1)
	path := commsThreadsPath + ref + "/"

	for _, step := range []struct {
		what string
		body any
	}{
		{"read/", nil},
		{"archive/", map[string]any{"archived": true}},
		{"mute/", map[string]any{"muted": true}},
		{"tasks/", map[string]any{"body": " Review the P5 plan by Friday "}},
		{"meetings/", nil},
	} {
		if code, out := w.Call(admin, http.MethodPost, path+step.what, step.body); code != http.StatusOK {
			t.Fatalf("%s: %d %v", step.what, code, out)
		}
	}
	if code, _ := w.Call(admin, http.MethodPost, path+"tasks/", map[string]any{"body": ""}); code != http.StatusBadRequest {
		t.Errorf("an empty task: %d", code)
	}

	th := threadByRef(auditPage(t, w, admin, http.MethodGet, commsMessages, nil), ref)
	if th["unread"] != float64(0) || th["mentions"] != float64(0) || th["archived"] != true || th["muted"] != true {
		t.Errorf("thread %v; want it read, archived and muted", th)
	}
	task := th["tasks"].([]any)[0].(map[string]any)
	meeting := th["meetings"].([]any)[0].(map[string]any)
	starts, _ := time.Parse(time.RFC3339, meeting["starts_at"].(string))
	tomorrow := time.Now().In(securityDay.Location()).AddDate(0, 0, 1)
	if task["body"] != "Review the P5 plan by Friday" || meeting["minutes"] != float64(45) ||
		starts.In(securityDay.Location()).Format("2006-01-02 15:04") != tomorrow.Format("2006-01-02")+" 10:00" {
		t.Errorf("task %v, meeting %v", task, meeting)
	}
	if other := threadByRef(auditPage(t, w, colleague, http.MethodGet, commsMessages, nil), ref); other["muted"] != false {
		t.Errorf("muting is the admin's own: %v", other["muted"])
	}
	if code, _ := w.Call(admin, http.MethodPost, path+"mute/", map[string]any{"muted": false}); code != http.StatusOK {
		t.Error("unmute")
	}
	if th := threadByRef(auditPage(t, w, admin, http.MethodGet, commsMessages, nil), ref); th["muted"] != false {
		t.Errorf("unmuted: %v", th["muted"])
	}
}

func firstName(full string) string {
	for i, r := range full {
		if r == ' ' {
			return full[:i]
		}
	}
	return full
}
