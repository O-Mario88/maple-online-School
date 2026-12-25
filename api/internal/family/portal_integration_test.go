package family

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"testing"
)

const (
	settingsURL  = "/api/v1/family/settings/"
	academicsURL = "/api/v1/family/academics/"
)

func TestParentSettingsPreferencesAccountAndGuardians(t *testing.T) {
	f := newFamilies(t)
	ctx := context.Background()
	// The school has approved the parent's link: a learner is in the portal only while that stands.
	if code, body := f.decide(f.registrar, f.link, "approve"); code != http.StatusOK {
		t.Fatalf("approve the link: %d %v", code, body)
	}

	// Seed a linked child in parent_portal_children and one guardian for f.parent.
	if _, err := f.w.Pool.Exec(ctx, `
		INSERT INTO parent_portal_children (parent_user_id, child_key, student_user_id, display_name, level_label, school_name, avatar_asset, active_term, sort_order)
		VALUES ($1, 'daniel', $2, 'Daniel', 'O-Level', 'Maple Online School', 'parent/pp-daniel.png', 'Term 2, 2026', 1)`,
		f.parent, f.student); err != nil {
		t.Fatalf("seed child: %v", err)
	}

	// 1. GET settings returns defaults, linked children, primary guardian, and assets.
	code, body := f.w.Call(f.parent, http.MethodGet, settingsURL, nil)
	if code != http.StatusOK {
		t.Fatalf("get settings: %d %v", code, body)
	}
	children, ok := body["children"].([]any)
	if !ok || len(children) != 1 {
		t.Fatalf("want 1 child, got %v", body["children"])
	}
	prefs := body["preferences"].(map[string]any)
	if prefs["photos"] != true || prefs["digest"] != true {
		t.Errorf("want default preferences true, got %v", prefs)
	}

	// 2. PUT preferences updates privacy switches, alert switches, and WhatsApp phone.
	code, updated := f.w.Call(f.parent, http.MethodPut, settingsURL+"preferences/", map[string]any{
		"photos":         false,
		"names":          true,
		"contact":        false,
		"digest":         true,
		"whatsapp_phone": "+256 772 999 000",
		"announcements":  true,
		"reminders":      false,
		"grades":         true,
		"messages":       true,
	})
	if code != http.StatusOK {
		t.Fatalf("put preferences: %d %v", code, updated)
	}
	if updated["photos"] != false || updated["reminders"] != false || updated["whatsapp_phone"] != "+256 772 999 000" {
		t.Errorf("unexpected updated preferences: %v", updated)
	}

	// 3. PATCH account updates parent full name and phone.
	code, acct := f.w.Call(f.parent, http.MethodPatch, settingsURL+"account/", map[string]any{
		"name":  "Mary Namukasa",
		"phone": "+256 772 111 222",
	})
	if code != http.StatusOK {
		t.Fatalf("patch account: %d %v", code, acct)
	}
	if acct["name"] != "Mary Namukasa" || acct["phone"] != "+256 772 111 222" {
		t.Errorf("unexpected account response: %v", acct)
	}

	// 4. POST guardian invites/creates a co-guardian.
	code, g := f.w.Call(f.parent, http.MethodPost, settingsURL+"guardians/", map[string]any{
		"name":    "John O.",
		"role":    "Guardian (Father)",
		"contact": "+256 772 555 444",
		"access":  "View Only",
	})
	if code != http.StatusCreated {
		t.Fatalf("create guardian: %d %v", code, g)
	}
	gid := strconv.FormatInt(int64(g["id"].(float64)), 10)

	// 5. Outsider parent cannot patch or delete f.parent's guardian.
	if code, _ := f.w.Call(f.outsiderParent, http.MethodPatch, settingsURL+"guardians/"+gid+"/", map[string]any{"access": "Full Access"}); code != http.StatusNotFound {
		t.Errorf("outsider patch guardian: want 404, got %d", code)
	}
	if code, _ := f.w.Call(f.outsiderParent, http.MethodDelete, settingsURL+"guardians/"+gid+"/", nil); code != http.StatusNotFound {
		t.Errorf("outsider delete guardian: want 404, got %d", code)
	}

	// 6. Owner parent upgrades access to Full Access, then deletes guardian.
	code, gUpd := f.w.Call(f.parent, http.MethodPatch, settingsURL+"guardians/"+gid+"/", map[string]any{
		"access": "Full Access",
	})
	if code != http.StatusOK || gUpd["access"] != "Full Access" {
		t.Fatalf("patch guardian: %d %v", code, gUpd)
	}
	if code, _ := f.w.Call(f.parent, http.MethodDelete, settingsURL+"guardians/"+gid+"/", nil); code != http.StatusNoContent {
		t.Fatalf("delete guardian: want 204, got %d", code)
	}
}

func TestParentAcademicsAndReportCardDownload(t *testing.T) {
	f := newFamilies(t)
	ctx := context.Background()
	// The school has approved the parent's link: a learner is in the portal only while that stands.
	if code, body := f.decide(f.registrar, f.link, "approve"); code != http.StatusOK {
		t.Fatalf("approve the link: %d %v", code, body)
	}

	// Seed two children and academic data for f.parent.
	if _, err := f.w.Pool.Exec(ctx, `
		INSERT INTO parent_portal_children (parent_user_id, child_key, student_user_id, display_name, level_label, school_name, avatar_asset, active_term, sort_order)
		VALUES
		  ($1, 'daniel', $2, 'Daniel', 'O-Level', 'Maple Online School', 'parent/pp-daniel.png', 'Term 2, 2026', 1),
		  ($1, 'grace', NULL, 'Grace', 'Primary 6', 'Green Valley School', 'parent/pp-grace.png', 'Term 2, 2026', 2)`,
		f.parent, f.student); err != nil {
		t.Fatalf("seed children: %v", err)
	}
	if _, err := f.w.Pool.Exec(ctx, `
		INSERT INTO parent_child_subject_scores (parent_user_id, child_key, term_label, subject, score, delta, tone, icon, sort_order)
		VALUES
		  ($1, 'daniel', 'Term 2, 2026', 'Mathematics', 86, 12, 'blue', 'calculator', 1),
		  ($1, 'grace', 'Term 2, 2026', 'Mathematics', 90, 12, 'blue', 'calculator', 1)`,
		f.parent); err != nil {
		t.Fatalf("seed subjects: %v", err)
	}
	if _, err := f.w.Pool.Exec(ctx, `
		INSERT INTO parent_child_homework (parent_user_id, child_key, term_label, title, topic, subject, due_label, date_label, status, tone, icon, sort_order)
		VALUES ($1, 'daniel', 'Term 2, 2026', 'Maths Worksheet', 'Algebra – Fractions', 'Mathematics', 'Today', 'Today', 'Due Today', 'blue', 'doc', 1)`,
		f.parent); err != nil {
		t.Fatalf("seed homework: %v", err)
	}
	if _, err := f.w.Pool.Exec(ctx, `
		INSERT INTO parent_child_grades (parent_user_id, child_key, term_label, assessment, title, topic, subject, score, grade, date_label, tone, icon, feedback_status, feedback_duration, feedback_text, feedback_paper_asset, is_featured_feedback, sort_order)
		VALUES ($1, 'daniel', 'Term 2, 2026', 'Mathematics Test 1', 'Mathematics Test', 'Algebra', 'Mathematics', 92, 'A', '24 Oct', 'blue', 'doc', 'Graded', '0:20', 'Great understanding of fractions.', 'parent/pp-paper.png', TRUE, 1)`,
		f.parent); err != nil {
		t.Fatalf("seed grades: %v", err)
	}
	if _, err := f.w.Pool.Exec(ctx, `
		INSERT INTO parent_child_teacher_notes (parent_user_id, child_key, term_label, teacher_name, teacher_role, avatar_asset, duration, body, date_label, sort_order)
		VALUES ($1, 'daniel', 'Term 2, 2026', 'Ms. Sarah N.', 'Mathematics Teacher', 'parent/pp-sarah.png', '0:20', 'Great work on the algebra test!', '24 Oct', 1)`,
		f.parent); err != nil {
		t.Fatalf("seed notes: %v", err)
	}
	var reportID int64
	if err := f.w.Pool.QueryRow(ctx, `
		INSERT INTO parent_child_report_cards (parent_user_id, child_key, term_label, title, academic_year, status, published_date, file_size, is_current, sort_order)
		VALUES ($1, 'daniel', 'Term 2, 2026', 'Term 1 Report Card', 'Academic Year 2026', 'Published', '15 Sept 2026', '2.0 MB', TRUE, 1)
		RETURNING id`,
		f.parent).Scan(&reportID); err != nil {
		t.Fatalf("seed report card: %v", err)
	}

	// 1. Default GET returns first child (daniel) with all academic sections.
	code, body := f.w.Call(f.parent, http.MethodGet, academicsURL, nil)
	if code != http.StatusOK {
		t.Fatalf("get academics: %d %v", code, body)
	}
	if body["selected_child_id"] != "daniel" {
		t.Errorf("want selected_child_id daniel, got %v", body["selected_child_id"])
	}
	subjects := body["subjects"].([]any)
	if len(subjects) != 1 || int(subjects[0].(map[string]any)["score"].(float64)) != 86 {
		t.Errorf("unexpected daniel subjects: %v", subjects)
	}

	// 2. Switching child_id=grace returns Grace's score (90).
	code, graceBody := f.w.Call(f.parent, http.MethodGet, academicsURL+"?child_id=grace", nil)
	if code != http.StatusOK {
		t.Fatalf("get grace academics: %d %v", code, graceBody)
	}
	if graceBody["selected_child_id"] != "grace" {
		t.Errorf("want selected_child_id grace, got %v", graceBody["selected_child_id"])
	}
	graceSubjects := graceBody["subjects"].([]any)
	if len(graceSubjects) != 1 || int(graceSubjects[0].(map[string]any)["score"].(float64)) != 90 {
		t.Errorf("unexpected grace subjects: %v", graceSubjects)
	}

	// 3. Report card download returns 200 with report content for owner parent and 404 for outsider.
	dlPath := academicsURL + "report-cards/" + strconv.FormatInt(reportID, 10) + "/download/"
	dlCode, dlBody := f.w.Raw(f.parent, httptest.NewRequest(http.MethodGet, dlPath, nil))
	if dlCode != http.StatusOK {
		t.Fatalf("download report card: want 200, got %d (%s)", dlCode, dlBody)
	}
	if !strings.Contains(dlBody, "Term 1 Report Card") || !strings.Contains(dlBody, "Daniel") {
		t.Errorf("report card body missing expected content: %s", dlBody)
	}

	outCode, _ := f.w.Raw(f.outsiderParent, httptest.NewRequest(http.MethodGet, dlPath, nil))
	if outCode != http.StatusNotFound {
		t.Errorf("outsider download report card: want 404, got %d", outCode)
	}
}
