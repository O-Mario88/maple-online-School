package family

import (
	"context"
	"encoding/json"
	"net/http"
	"testing"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

func TestFamilyApprovalsAndAttendanceLifecycle(t *testing.T) {
	w := testkit.New(t)
	h := NewHandler(NewPostgresStore(w.Pool), w.Auth.RequireUser)
	r := chi.NewRouter()
	h.Mount(r)
	w.Router = r

	ctx := context.Background()
	parentID := w.Person("parent", "", 0)

	var approvalID int64
	if err := w.Pool.QueryRow(ctx, `
		INSERT INTO family_booking_approvals (parent_user_id, ref_key, item_title, child_name, requested_label, teacher_name, verified, rating_label, price_ugx, status)
		VALUES ($1, 'ap-1', '1-to-1 Algebra Tutoring', 'Daniel Okello', 'Today', 'Ms. Sarah Kimani', true, '4.9', 35000, 'pending')
		RETURNING id`, parentID).Scan(&approvalID); err != nil {
		t.Fatalf("insert approval: %v", err)
	}
	var ohID int64
	if err := w.Pool.QueryRow(ctx, `
		INSERT INTO family_office_hours (parent_user_id, slot_label, teacher_name, place_label, booked)
		VALUES ($1, 'Thu 4:00 PM', 'Mr. Kato', 'Maple Live', false)
		RETURNING id`, parentID).Scan(&ohID); err != nil {
		t.Fatalf("insert office hour: %v", err)
	}
	if _, err := w.Pool.Exec(ctx, `
		INSERT INTO family_attendance_records (parent_user_id, child_key, child_name, day_label, detail, status, sort_order)
		VALUES ($1, 'k1', 'Daniel Okello', 'Monday', 'Checked in 7:45 AM', 'present', 1)`, parentID); err != nil {
		t.Fatalf("insert attendance: %v", err)
	}

	// 1. GET approvals
	code, body := w.Call(parentID, http.MethodGet, approvalsPrefix, nil)
	if code != http.StatusOK {
		t.Fatalf("GET approvals = %d: %v", code, body)
	}
	if approvals, ok := body["approvals"].([]any); !ok || len(approvals) != 1 {
		t.Fatalf("unexpected approvals: %v", body)
	}
	if hours, ok := body["office_hours"].([]any); !ok || len(hours) != 1 {
		t.Fatalf("unexpected office_hours: %v", body)
	}

	// 2. POST decide approval
	code, body = w.Call(parentID, http.MethodPost, approvalsPrefix+jsonInt(approvalID)+"/decide/", map[string]any{"decision": "approved"})
	if code != http.StatusOK {
		t.Fatalf("POST decide = %d: %v", code, body)
	}
	if body["status"] != "approved" || body["payment_method"] != "MTN MoMo" {
		t.Fatalf("unexpected decided item: %v", body)
	}

	// 3. POST book office hour
	code, body = w.Call(parentID, http.MethodPost, officeHourPrefix+jsonInt(ohID)+"/book/", nil)
	if code != http.StatusOK || body["booked"] != true {
		t.Fatalf("POST book office hour = %d: %v", code, body)
	}

	// 4. POST excuse absence + GET attendance
	code, body = w.Call(parentID, http.MethodPost, attendancePrefix+"excuse/", map[string]any{
		"child_key":  "k1",
		"child_name": "Daniel Okello",
		"reason":     "Sick",
		"note":       "Clinic visit",
	})
	if code != http.StatusCreated {
		t.Fatalf("POST excuse = %d: %v", code, body)
	}

	code, body = w.Call(parentID, http.MethodGet, attendancePrefix+"?child=k1", nil)
	if code != http.StatusOK {
		t.Fatalf("GET attendance = %d: %v", code, body)
	}
	if excuses, ok := body["excuses"].([]any); !ok || len(excuses) != 1 {
		t.Fatalf("expected 1 excuse, got %v", body)
	}
	if feed, ok := body["feed"].([]any); !ok || len(feed) < 2 {
		t.Fatalf("expected >= 2 attendance rows, got %v", body)
	}
}

func jsonInt(v int64) string {
	b, _ := json.Marshal(v)
	return string(b)
}
