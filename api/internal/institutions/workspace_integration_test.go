package institutions

import (
	"context"
	"net/http"
	"testing"
)

const workspaceURL = "/api/v1/institutions/workspace/"

func TestSchoolAdminWorkspaceAndModuleActions(t *testing.T) {
	w := newWorld(t)
	ctx := context.Background()

	schoolID := w.School("Workspace Academy")
	head := w.Person("institution", "headteacher", schoolID)
	student := w.Person("student", "student", schoolID)
	track(t, w, schoolID)

	// Seed one workspace module for schoolID.
	if _, err := w.Pool.Exec(ctx, `
		INSERT INTO school_admin_workspace_modules (institution_id, module_key, payload_json)
		VALUES ($1, 'attendance', '{"section":{"date":"Mon, 26 Oct 2026"},"shared":{"me":{"name":"Mary N."}}}'::jsonb)`, schoolID); err != nil {
		t.Fatalf("seed workspace: %v", err)
	}

	// 1. Non-leader gets 403; unknown module gets 400.
	if code, _ := w.Call(student, http.MethodGet, workspaceURL+"attendance/", nil); code != http.StatusForbidden {
		t.Errorf("student get workspace: want 403, got %d", code)
	}
	if code, _ := w.Call(head, http.MethodGet, workspaceURL+"nonexistent/", nil); code != http.StatusBadRequest {
		t.Errorf("unknown module: want 400, got %d", code)
	}

	// 2. Headteacher reads attendance workspace module.
	code, body := w.Call(head, http.MethodGet, workspaceURL+"attendance/", nil)
	if code != http.StatusOK {
		t.Fatalf("get attendance workspace: %d %v", code, body)
	}
	if int64(body["institution_id"].(float64)) != schoolID {
		t.Errorf("want institution_id %d, got %v", schoolID, body["institution_id"])
	}

	// 3. PUT workspace persists updated module section.
	code, saved := w.Call(head, http.MethodPut, workspaceURL+"profile/", map[string]any{
		"section": map[string]any{"published": true, "basic": map[string]any{"name": "Workspace Academy"}},
	})
	if code != http.StatusOK || saved["module"] != "profile" {
		t.Fatalf("put workspace profile: %d %v", code, saved)
	}

	// 4. Dedicated operational mutations all succeed and persist.
	if code, res := w.Call(head, http.MethodPost, "/api/v1/institutions/attendance/scans/", map[string]any{
		"student_name": "Daniel Okello", "class_label": "P4A", "scan_mode": "Gate Entry", "status": "On time", "badge_code": "KHS-001",
	}); code != http.StatusCreated || res["student_name"] != "Daniel Okello" {
		t.Fatalf("gate scan: %d %v", code, res)
	}

	if code, res := w.Call(head, http.MethodPost, "/api/v1/institutions/timetable/slots/", map[string]any{
		"day_label": "Mon", "time_label": "08:00", "class_label": "P4A", "subject": "Mathematics", "teacher_name": "Ms. Sarah N.", "room": "Room 4",
	}); code != http.StatusCreated || res["subject"] != "Mathematics" {
		t.Fatalf("timetable slot: %d %v", code, res)
	}

	if code, res := w.Call(head, http.MethodPost, "/api/v1/institutions/report-cards/publish/", map[string]any{
		"student_name": "Daniel Okello", "class_label": "P4A", "term_label": "Term 2, 2026", "status": "Published",
	}); code != http.StatusCreated || res["status"] != "Published" {
		t.Fatalf("report card publish: %d %v", code, res)
	}

	if code, res := w.Call(head, http.MethodPost, "/api/v1/institutions/library/items/", map[string]any{
		"title": "P4 Maths Revision Pack", "subject": "Mathematics", "grade": "P4", "kind": "PDF", "visibility": "Private", "folder_name": "Mathematics",
	}); code != http.StatusCreated || res["title"] != "P4 Maths Revision Pack" {
		t.Fatalf("library item: %d %v", code, res)
	}

	if code, res := w.Call(head, http.MethodPost, "/api/v1/institutions/accounting/journals/", map[string]any{
		"entry_date": "Oct 26, 2026", "description": "Term 2 Tuition Receipt", "debit_account": "1000 Cash", "credit_account": "4000 Tuition Revenue", "amount_ugx": 1500000,
	}); code != http.StatusCreated || int64(res["amount_ugx"].(float64)) != 1500000 {
		t.Fatalf("accounting journal: %d %v", code, res)
	}

	if code, res := w.Call(head, http.MethodPost, "/api/v1/institutions/admissions/inquiries/", map[string]any{
		"applicant_name": "Grace Akol", "grade_applying": "P5", "parent_contact": "+256 772 999 111", "stage": "Application", "source": "School Network",
	}); code != http.StatusCreated || res["stage"] != "Application" {
		t.Fatalf("admissions inquiry: %d %v", code, res)
	}

	if code, res := w.Call(head, http.MethodPost, "/api/v1/institutions/onboarding/complete/", map[string]any{
		"school_name": "Workspace Academy", "motto": "Learn and Lead", "curriculum": "UNEB", "published": true,
	}); code != http.StatusCreated || res["published"] != true {
		t.Fatalf("onboarding complete: %d %v", code, res)
	}
}
