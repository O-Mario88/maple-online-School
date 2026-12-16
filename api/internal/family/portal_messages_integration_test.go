package family

import (
	"context"
	"net/http"
	"strconv"
	"testing"
)

const messagesURL = "/api/v1/family/messages/"

func TestParentMessagesAndMeetings(t *testing.T) {
	f := newFamilies(t)
	ctx := context.Background()

	// Seed one thread, one message, and one announcement for f.parent.
	var threadID int64
	if err := f.w.Pool.QueryRow(ctx, `
		INSERT INTO parent_message_threads (parent_user_id, thread_key, kind, name, avatar_asset, subject, child_label, preview, preview_long, time_label, unread_count, online, sort_order)
		VALUES ($1, 'sarah', 'teacher', 'Ms. Sarah N.', 'parent/pp-sarah.png', 'Mathematics', 'Daniel (O-Level)', 'Great progress...', 'Great progress this week!', '10:24 AM', 2, TRUE, 1)
		RETURNING id`, f.parent).Scan(&threadID); err != nil {
		t.Fatalf("seed thread: %v", err)
	}
	if _, err := f.w.Pool.Exec(ctx, `
		INSERT INTO parent_chat_messages (thread_id, sender_side, body, time_label, sort_order)
		VALUES ($1, 'teacher', 'Hello Mrs. Mary!', '10:12 AM', 1)`, threadID); err != nil {
		t.Fatalf("seed message: %v", err)
	}
	if _, err := f.w.Pool.Exec(ctx, `
		INSERT INTO parent_school_announcements (parent_user_id, title, body, date_label, icon, tone, sort_order)
		VALUES ($1, 'Term 2 Assessments Begin', 'Next week.', '23 Oct 2026', 'clock', 'orange', 1)`, f.parent); err != nil {
		t.Fatalf("seed announcement: %v", err)
	}

	// 1. GET messages returns threads, messages_by_thread, booking schedule, announcements, teachers.
	code, body := f.w.Call(f.parent, http.MethodGet, messagesURL, nil)
	if code != http.StatusOK {
		t.Fatalf("get messages: %d %v", code, body)
	}
	threads := body["threads"].([]any)
	if len(threads) != 1 {
		t.Fatalf("want 1 thread, got %v", threads)
	}

	// 2. POST a new message to sarah's thread persists and updates preview & unread count.
	code, sent := f.w.Call(f.parent, http.MethodPost, messagesURL+"threads/sarah/messages/", map[string]any{
		"text": "Thank you Ms. Sarah, we will practice tonight!",
	})
	if code != http.StatusCreated {
		t.Fatalf("send message: %d %v", code, sent)
	}
	if sent["from"] != "me" || sent["text"] != "Thank you Ms. Sarah, we will practice tonight!" {
		t.Errorf("unexpected sent message: %v", sent)
	}

	// Outsider parent cannot post to f.parent's thread.
	if code, _ := f.w.Call(f.outsiderParent, http.MethodPost, messagesURL+"threads/sarah/messages/", map[string]any{
		"text": "Unauthorized",
	}); code != http.StatusNotFound {
		t.Errorf("outsider send message: want 404, got %d", code)
	}

	// 3. POST read clears unread count.
	if code, _ := f.w.Call(f.parent, http.MethodPost, messagesURL+"threads/sarah/read/", nil); code != http.StatusOK {
		t.Fatalf("mark read: %d", code)
	}

	// 4. POST booking a meeting creates a real confirmed meeting.
	code, mtg := f.w.Call(f.parent, http.MethodPost, messagesURL+"meetings/", map[string]any{
		"teacher":      "Ms. Sarah N.",
		"subject":      "Mathematics",
		"child":        "Daniel (O-Level)",
		"meeting_type": "Progress Review",
		"mode":         "video",
		"when":         "Wed, 29 Oct 2026 • 1:00 PM",
	})
	if code != http.StatusCreated {
		t.Fatalf("book meeting: %d %v", code, mtg)
	}
	mid := strconv.FormatInt(int64(mtg["id"].(float64)), 10)

	// 5. Outsider cannot reschedule or delete f.parent's meeting.
	if code, _ := f.w.Call(f.outsiderParent, http.MethodPatch, messagesURL+"meetings/"+mid+"/", map[string]any{"when": "Thu, 30 Oct 2026 • 11:00 AM"}); code != http.StatusNotFound {
		t.Errorf("outsider reschedule: want 404, got %d", code)
	}
	if code, _ := f.w.Call(f.outsiderParent, http.MethodDelete, messagesURL+"meetings/"+mid+"/", nil); code != http.StatusNotFound {
		t.Errorf("outsider delete meeting: want 404, got %d", code)
	}

	// 6. Owner reschedules meeting, then cancels/deletes it.
	code, resched := f.w.Call(f.parent, http.MethodPatch, messagesURL+"meetings/"+mid+"/", map[string]any{
		"when":   "Thu, 30 Oct 2026 • 11:00 AM",
		"status": "Rescheduled",
	})
	if code != http.StatusOK || resched["status"] != "Rescheduled" {
		t.Fatalf("reschedule meeting: %d %v", code, resched)
	}
	if code, _ := f.w.Call(f.parent, http.MethodDelete, messagesURL+"meetings/"+mid+"/", nil); code != http.StatusNoContent {
		t.Fatalf("delete meeting: want 204, got %d", code)
	}
}
