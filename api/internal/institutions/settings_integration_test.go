package institutions

import (
	"context"
	"net/http"
	"strconv"
	"strings"
	"testing"
)

const instSettingsURL = "/api/v1/institutions/settings/"

func TestSchoolAdminSettingsUsersPermissionsProfileAndAudit(t *testing.T) {
	w := newWorld(t)
	ctx := context.Background()

	schoolID := w.School("Settings Academy")
	otherSchool := w.School("Other Academy")
	head := w.Person("institution", "headteacher", schoolID)
	otherHead := w.Person("institution", "headteacher", otherSchool)
	teacher := w.Person("teacher", "subject_teacher", schoolID)
	student := w.Person("student", "student", schoolID)
	track(t, w, schoolID)
	track(t, w, otherSchool)

	// Seed baseline profile & permission row for schoolID.
	if _, err := w.Pool.Exec(ctx, `
		INSERT INTO school_settings_profile (institution_id, school_name) VALUES ($1, 'Settings Academy')`, schoolID); err != nil {
		t.Fatalf("seed profile: %v", err)
	}
	if _, err := w.Pool.Exec(ctx, `
		INSERT INTO school_role_permissions (institution_id, role_name, area, label, allowed, sort_order)
		VALUES ($1, 'Bursar', 'Finance', 'Manage fee structures', TRUE, 1)`, schoolID); err != nil {
		t.Fatalf("seed perm: %v", err)
	}

	// 1. Student and non-leader teacher get 403 Forbidden.
	if code, _ := w.Call(student, http.MethodGet, instSettingsURL, nil); code != http.StatusForbidden {
		t.Errorf("student get settings: want 403, got %d", code)
	}
	if code, _ := w.Call(teacher, http.MethodGet, instSettingsURL, nil); code != http.StatusForbidden {
		t.Errorf("teacher get settings: want 403, got %d", code)
	}

	// 2. Headteacher gets 200 with school profile, users, permissions, and audit log.
	code, body := w.Call(head, http.MethodGet, instSettingsURL, nil)
	if code != http.StatusOK {
		t.Fatalf("head get settings: %d %v", code, body)
	}
	if int64(body["institution_id"].(float64)) != schoolID {
		t.Errorf("want institution_id %d, got %v", schoolID, body["institution_id"])
	}

	// 3. POST user invites a new staff member and writes an audit entry.
	code, staff := w.Call(head, http.MethodPost, instSettingsURL+"users/", map[string]any{
		"name":  "Grace Auma",
		"email": "grace.auma@settings.ac.ug",
		"role":  "Bursar",
	})
	if code != http.StatusCreated {
		t.Fatalf("add staff: %d %v", code, staff)
	}
	staffID := strconv.FormatInt(int64(staff["id"].(float64)), 10)

	// 4. Other school's headteacher cannot modify or delete this school's staff.
	if code, _ := w.Call(otherHead, http.MethodPatch, instSettingsURL+"users/"+staffID+"/", map[string]any{"role": "Principal"}); code != http.StatusNotFound {
		t.Errorf("otherHead patch staff: want 404, got %d", code)
	}
	if code, _ := w.Call(otherHead, http.MethodDelete, instSettingsURL+"users/"+staffID+"/", nil); code != http.StatusNotFound {
		t.Errorf("otherHead delete staff: want 404, got %d", code)
	}

	// 5. Owner head updates staff role & status, then toggles permission, then updates profile/billing.
	code, upd := w.Call(head, http.MethodPatch, instSettingsURL+"users/"+staffID+"/", map[string]any{
		"role":   "Deputy Head (DOS)",
		"status": "Active",
	})
	if code != http.StatusOK || upd["role"] != "Deputy Head (DOS)" || upd["status"] != "Active" {
		t.Fatalf("patch staff: %d %v", code, upd)
	}

	code, perm := w.Call(head, http.MethodPut, instSettingsURL+"permissions/", map[string]any{
		"role":    "Bursar",
		"area":    "Finance",
		"label":   "Manage fee structures",
		"allowed": false,
	})
	if code != http.StatusOK || perm["allowed"] != false {
		t.Fatalf("toggle permission: %d %v", code, perm)
	}

	code, prof := w.Call(head, http.MethodPatch, instSettingsURL+"profile/", map[string]any{
		"school_name":    "Settings Academy Kampala",
		"payment_method": "Airtel Money (****9988)",
	})
	if code != http.StatusOK || prof["payment_method"] != "Airtel Money (****9988)" {
		t.Fatalf("patch profile: %d %v", code, prof)
	}

	// 6. Verify immutable audit log recorded all mutations (>= 4 entries).
	code, after := w.Call(head, http.MethodGet, instSettingsURL, nil)
	if code != http.StatusOK {
		t.Fatalf("get after mutations: %d", code)
	}
	logs := after["log"].([]any)
	if len(logs) < 4 {
		t.Errorf("want at least 4 audit log entries after mutations, got %d (%v)", len(logs), logs)
	}

	// 7. Delete staff member returns 204.
	if code, _ := w.Call(head, http.MethodDelete, instSettingsURL+"users/"+staffID+"/", nil); code != http.StatusNoContent {
		t.Fatalf("delete staff: want 204, got %d", code)
	}

	// 8. A brand-new second school never sees another school's settings, users, or hardcoded Kampala Hill data.
	schoolB := w.School("Gulu Valley School")
	headB := w.Person("teacher", "headteacher", schoolB)
	code, bodyB := w.Call(headB, http.MethodGet, instSettingsURL, nil)
	if code != http.StatusOK {
		t.Fatalf("new school settings: want 200, got %d %v", code, bodyB)
	}
	profB := bodyB["profile"].(map[string]any)
	if name, _ := profB["school_name"].(string); !strings.HasPrefix(name, "Gulu Valley School") {
		t.Errorf("new school leaked wrong school_name: got %v", profB["school_name"])
	}
	if len(bodyB["users"].([]any)) != 0 {
		t.Errorf("new school leaked staff users from another school: %v", bodyB["users"])
	}
	if len(bodyB["log"].([]any)) != 0 {
		t.Errorf("new school leaked audit log from another school: %v", bodyB["log"])
	}
}
