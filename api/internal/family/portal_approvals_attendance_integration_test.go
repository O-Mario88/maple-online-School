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
	childID := w.Person("student", "", 0)
	otherParentID := w.Person("parent", "", 0)
	unlinkedChildID := w.Person("student", "", 0)

	// Link parentID -> childID as approved via authoritative parent_portal_parentstudentlink.
	w.LinkParent(parentID, childID, "approved")

	var approvalID int64
	if err := w.Pool.QueryRow(ctx, `
		INSERT INTO family_booking_approvals (parent_user_id, child_user_id, ref_key, item_title, requested_label, teacher_name, verified, rating_label, price_ugx, status)
		VALUES ($1, $2, 'ap-1', '1-to-1 Algebra Tutoring', 'Today', 'Ms. Sarah Kimani', true, '4.9', 35000, 'pending')
		RETURNING id`, parentID, childID).Scan(&approvalID); err != nil {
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
		INSERT INTO family_attendance_records (parent_user_id, child_user_id, day_label, detail, status, sort_order)
		VALUES ($1, $2, 'Monday', 'Checked in 7:45 AM', 'present', 1)`, parentID, childID); err != nil {
		t.Fatalf("insert attendance: %v", err)
	}

	// 1. GET approvals (resolved from real child user via parent_portal_parentstudentlink)
	code, body := w.Call(parentID, http.MethodGet, approvalsPrefix, nil)
	if code != http.StatusOK {
		t.Fatalf("GET approvals = %d: %v", code, body)
	}
	approvals, ok := body["approvals"].([]any)
	if !ok || len(approvals) != 1 {
		t.Fatalf("unexpected approvals: %v", body)
	}
	firstApproval := approvals[0].(map[string]any)
	if int64(firstApproval["child_user_id"].(float64)) != childID {
		t.Fatalf("expected child_user_id %d, got %v", childID, firstApproval)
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

	// 4. POST excuse absence for linked child + GET attendance. In no class, there is no teacher to tell, so nothing is kept.
	if code, body = w.Call(parentID, http.MethodPost, attendancePrefix+"excuse/", map[string]any{"child_user_id": childID, "reason": "Sick"}); code != http.StatusConflict {
		t.Fatalf("an excuse nobody would hear = %d: %v", code, body)
	}
	school := w.School("Excuse School")
	w.Enrol(w.Class(school, w.Person("teacher", "class_teacher", school)), childID)
	t.Cleanup(func() {
		_, _ = w.Pool.Exec(context.Background(), `DELETE FROM school_attendance_notices WHERE school_id = $1`, school)
	})
	code, body = w.Call(parentID, http.MethodPost, attendancePrefix+"excuse/", map[string]any{
		"child_user_id": childID,
		"reason":        "Sick",
		"note":          "Clinic visit",
	})
	if code != http.StatusCreated {
		t.Fatalf("POST excuse = %d: %v", code, body)
	}
	if int64(body["child_user_id"].(float64)) != childID {
		t.Fatalf("expected excuse child_user_id %d, got %v", childID, body)
	}

	code, body = w.Call(parentID, http.MethodGet, attendancePrefix+"?child="+jsonInt(childID), nil)
	if code != http.StatusOK {
		t.Fatalf("GET attendance = %d: %v", code, body)
	}
	if excuses, ok := body["excuses"].([]any); !ok || len(excuses) != 1 {
		t.Fatalf("expected 1 excuse, got %v", body)
	}
	feed, _ := body["feed"].([]any)
	if len(feed) != 1 {
		t.Fatalf("today is the one day anything is known about, never the stored sample: %v", feed)
	}
	if day := feed[0].(map[string]any); day["status"] != "excused" || day["detail"] != "Sick · excused by you" {
		t.Fatalf("today reads as excused: %v", day)
	}

	// 5. Isolation: parent cannot view or excuse an unlinked child, and a parent with no linked children sees empty state.
	code, _ = w.Call(parentID, http.MethodGet, attendancePrefix+"?child="+jsonInt(unlinkedChildID), nil)
	if code != http.StatusForbidden {
		t.Fatalf("expected 403 for unlinked child attendance, got %d", code)
	}
	code, _ = w.Call(parentID, http.MethodPost, attendancePrefix+"excuse/", map[string]any{
		"child_user_id": unlinkedChildID,
		"reason":        "Sick",
	})
	if code != http.StatusForbidden {
		t.Fatalf("expected 403 for unlinked child excuse, got %d", code)
	}
	code, body = w.Call(otherParentID, http.MethodGet, attendancePrefix, nil)
	if code != http.StatusOK {
		t.Fatalf("GET attendance for new parent = %d: %v", code, body)
	}
	if children, _ := body["children"].([]any); len(children) != 0 {
		t.Fatalf("new parent must have 0 children, got %v", children)
	}
	if feed, _ := body["feed"].([]any); len(feed) != 0 {
		t.Fatalf("new parent must have 0 attendance rows, got %v", feed)
	}
}

func jsonInt(v int64) string {
	b, _ := json.Marshal(v)
	return string(b)
}
