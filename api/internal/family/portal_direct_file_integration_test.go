package family

import (
	"context"
	"net/http"
	"strconv"
	"testing"

	"github.com/O-Mario88/maple-online-School/api/internal/messages"
)

// Acceptance audit A102: a parent's attached file was made up by the page and dropped by the server without a word.
func TestAParentsFileReachesTheTeacher(t *testing.T) {
	f := newFamilies(t)
	f.w.Router = familyRouter(f.w, NewPostgresStore(f.w.Pool).WithPhotos(photoOf{}))
	ctx := context.Background()
	t.Cleanup(func() {
		_, _ = f.w.Pool.Exec(ctx, `DELETE FROM msg_threads WHERE staff_id = $1`, f.teacher)
		_, _ = f.w.Pool.Exec(ctx, `DELETE FROM media_files WHERE owner_id = ANY($1)`, []int64{f.parent, f.outsiderParent})
	})
	thread := f.id(t, `INSERT INTO msg_threads (kind, student_id, staff_id, subject, category, created_by)
		VALUES ('direct', $1, $2, 'Message from the page', 'academic', $1) RETURNING id`, f.student, f.teacher)
	upload := func(owner int64, kind, key string) string {
		var id string
		if err := f.w.Pool.QueryRow(ctx, `INSERT INTO media_files (owner_id, content_type, size_bytes, sha256, storage_key)
			VALUES ($1, $2, 240000, repeat('a', 64), $3) RETURNING id::text`, owner, kind, key+strconv.FormatInt(owner, 10)).Scan(&id); err != nil {
			t.Fatal(err)
		}
		return id
	}
	letter := upload(f.parent, "application/pdf", "test/letter-")
	key := "dm-" + strconv.FormatInt(thread, 10)
	send := func(key string, body map[string]any) (int, map[string]any) {
		return f.w.Call(f.parent, http.MethodPost, messagesURL+"threads/"+key+"/messages/", body)
	}

	for name, in := range map[string]map[string]any{
		"a file nobody uploaded":     {"text": "The letter.", "file_name": "Parent_Note_Attachment.pdf", "file_size": "240 KB"},
		"somebody else's upload":     {"text": "The letter.", "file_name": "letter.pdf", "media": upload(f.outsiderParent, "application/pdf", "test/theirs-")},
		"a voice note":               {"text": "The letter.", "file_name": "letter.pdf", "media": upload(f.parent, "audio/mp4", "test/voice-")},
		"an id that isn't one":       {"text": "The letter.", "file_name": "letter.pdf", "media": "letter"},
		"a file with no name":        {"text": "The letter.", "media": letter},
		"a telephone number as name": {"text": "The letter.", "file_name": "0772 123 456.pdf", "media": letter},
	} {
		if code, out := send(key, in); code != http.StatusBadRequest || out["detail"] == nil {
			t.Errorf("%s: %d %v", name, code, out)
		}
	}
	if n := f.id(t, `SELECT count(*) FROM msg_messages WHERE thread_id = $1`, thread); n != 0 {
		t.Fatalf("a message went without its file: %d", n)
	}

	code, sent := send(key, map[string]any{"text": "The clinic's letter.", "file_name": "Clinic letter.pdf", "media": letter})
	same := func(got any) bool {
		m, _ := got.(map[string]any)
		return m["name"] == "Clinic letter.pdf" && m["size"] == "240 KB" && m["url"] == "/media/"+letter
	}
	if code != http.StatusCreated || !same(sent["file"]) {
		t.Fatalf("the parent sends it: %d %v", code, sent)
	}
	_, page := f.w.Call(f.parent, http.MethodGet, messagesURL, nil)
	if msgs := page["messages_by_thread"].(map[string]any)[key].([]any); len(msgs) != 1 || !same(msgs[0].(map[string]any)["file"]) {
		t.Errorf("the parent sees it: %v", msgs)
	}

	th, err := messages.NewPostgresStore(f.w.Pool).WithFiles(photoOf{}).Thread(ctx, f.teacher, thread)
	if err != nil || len(th.Messages) != 1 || th.Messages[0].File == nil {
		t.Fatalf("the teacher opens the conversation: %+v %v", th, err)
	}
	if got := *th.Messages[0].File; got.Name != "Clinic letter.pdf" || got.SizeBytes != 240000 || got.URL != "/media/"+letter {
		t.Errorf("the teacher's copy: %+v", got)
	}

	// A conversation of the page's own has no teacher to receive a file, so it refuses one and keeps the message back.
	f.id(t, `INSERT INTO parent_message_threads (parent_user_id, thread_key, kind, name) VALUES ($1, 'support', 'support', 'Maple Support') RETURNING id`, f.parent)
	if code, out := send("support", map[string]any{"text": "A receipt.", "file_name": "Receipt.pdf", "media": letter}); code != http.StatusBadRequest {
		t.Errorf("a file with nowhere to go: %d %v", code, out)
	}
}
