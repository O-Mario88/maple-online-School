package family

import (
	"context"
	"net/http"
	"strconv"
	"strings"
	"testing"
	"time"
)

func TestBookingOffersTheNextTwoSchoolWeeks(t *testing.T) {
	for _, day := range []int{21, 27} { // a Monday and the Sunday after it
		b := bookingConfig(time.Date(2026, time.December, day, 9, 0, 0, 0, time.UTC))
		if b.Teacher != "" || b.Range != "Dec 28 – Jan 1, 2027" || len(b.Weeks) != 2 || b.Weeks[1].Range != "Jan 4 – Jan 8, 2027" {
			t.Fatalf("on 2026-12-%d: %+v", day, b)
		}
		if d := b.Days[0]; d.Dow != "Mon" || d.Date != "28 Dec" || d.Year != 2026 || b.Days[4].Year != 2027 {
			t.Errorf("on 2026-12-%d the days are %+v", day, b.Days)
		}
	}
}

// Audit finding F-015: a real family was offered the sample teacher, and a meeting nobody had agreed to was Confirmed.
func TestAParentAsksTheirOwnTeacherForAMeeting(t *testing.T) {
	f := newFamilies(t)
	ctx := context.Background()
	book := func(teacher string) (int, map[string]any) {
		return f.w.Call(f.parent, http.MethodPost, messagesURL+"meetings/", map[string]any{
			"teacher": teacher, "meeting_type": "Progress Review", "mode": "phone", "when": "Tue, 29 Dec 2026 • 3:00 PM"})
	}
	_, body := f.w.Call(f.parent, http.MethodGet, messagesURL, nil)
	if b := body["booking"].(map[string]any); b["teacher"] != "" {
		t.Errorf("no teacher is made up: %v", b["teacher"])
	}
	for _, name := range []string{"", "Ms. Sarah N."} {
		if code, res := book(name); code != http.StatusBadRequest {
			t.Errorf("a meeting with %q: %d %v", name, code, res)
		}
	}

	var thread int64
	if err := f.w.Pool.QueryRow(ctx, `INSERT INTO msg_threads (kind, student_id, staff_id, subject, category, created_by)
		VALUES ('direct', $1, $2, 'Message from the page', 'academic', $1) RETURNING id`, f.student, f.teacher).Scan(&thread); err != nil {
		t.Fatal(err)
	}
	last := func() string {
		var text string
		var author int64
		if err := f.w.Pool.QueryRow(ctx, `SELECT body, author_id FROM msg_messages WHERE thread_id = $1 ORDER BY id DESC LIMIT 1`, thread).Scan(&text, &author); err != nil {
			t.Fatal(err)
		}
		if author != f.parent {
			t.Errorf("written by %d, want the parent", author)
		}
		return text
	}
	_, body = f.w.Call(f.parent, http.MethodGet, messagesURL, nil)
	teacher, _ := body["booking"].(map[string]any)["teacher"].(string)
	if teacher == "" || len(body["teachers"].([]any)) != 1 {
		t.Fatalf("the child's own teacher is offered: %v", body["teachers"])
	}
	code, m := book(teacher)
	if code != http.StatusCreated || m["status"] != "Requested" || m["teacher"] != teacher || m["child"] == "" {
		t.Fatalf("book: %d %v", code, m)
	}
	if text := last(); !strings.Contains(text, "Progress Review (phone call) on Tue, 29 Dec 2026 • 3:00 PM") {
		t.Errorf("the teacher is asked: %q", text)
	}
	one := messagesURL + "meetings/" + strconv.FormatInt(int64(m["id"].(float64)), 10) + "/"
	if code, _ := f.w.Call(f.parent, http.MethodPatch, one, map[string]any{"status": "Confirmed"}); code != http.StatusBadRequest {
		t.Errorf("a parent can't confirm for the teacher: %d", code)
	}
	if code, res := f.w.Call(f.parent, http.MethodPatch, one, map[string]any{"when": "Wed, 30 Dec 2026 • 1:00 PM", "status": "Rescheduled"}); code != http.StatusOK {
		t.Fatalf("move: %d %v", code, res)
	}
	if text := last(); !strings.Contains(text, "to Wed, 30 Dec 2026 • 1:00 PM") {
		t.Errorf("the teacher hears about the move: %q", text)
	}
	if code, _ := f.w.Call(f.parent, http.MethodDelete, one, nil); code != http.StatusNoContent {
		t.Fatalf("cancel: %d", code)
	}
	if text := last(); !strings.Contains(text, "cancelled our meeting on Wed, 30 Dec 2026") {
		t.Errorf("the teacher hears about the cancellation: %q", text)
	}
}
