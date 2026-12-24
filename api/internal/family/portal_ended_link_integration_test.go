package family

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"testing"
)

// The audit of 24 December 2026 (F-38) had a school decline a parent's approved link to a child. The newer pages
// refused the parent at once, but the parent portal went on listing the child and serving their stored grades,
// homework, teacher notes and report card, because its own list of children was never checked against the link. A
// portal child who is a real learner is the parent's to see only while an approved link stands.
func TestAChildWhoseLinkEndedLeavesTheParentPortal(t *testing.T) {
	f := newFamilies(t)
	ctx := context.Background()
	if code, body := f.decide(f.registrar, f.link, "approve"); code != http.StatusOK {
		t.Fatalf("approve the link: %d %v", code, body)
	}
	seed := func(what, q string, args ...any) {
		t.Helper()
		if _, err := f.w.Pool.Exec(ctx, q, args...); err != nil {
			t.Fatalf("%s: %v", what, err)
		}
	}
	seed("children", `
		INSERT INTO parent_portal_children (parent_user_id, child_key, student_user_id, display_name, level_label, school_name, avatar_asset, active_term, sort_order)
		VALUES ($1, 'grace', $2, 'Grace', 'Senior 2', 'Family School', '', 'Term 2, 2026', 1),
		       ($1, 'sample', NULL, 'Sample child', 'Primary 6', 'Maple Online School', '', 'Term 2, 2026', 2)`, f.parent, f.student)
	seed("subjects", `
		INSERT INTO parent_child_subject_scores (parent_user_id, child_key, term_label, subject, score, delta, tone, icon, sort_order)
		VALUES ($1, 'grace', 'Term 2, 2026', 'Mathematics', 90, 12, 'blue', 'calculator', 1),
		       ($1, 'sample', 'Term 2, 2026', 'Mathematics', 61, 2, 'blue', 'calculator', 1)`, f.parent)
	var reportID int64
	if err := f.w.Pool.QueryRow(ctx, `
		INSERT INTO parent_child_report_cards (parent_user_id, child_key, term_label, title, academic_year, status, published_date, file_size, is_current, sort_order)
		VALUES ($1, 'grace', 'Term 2, 2026', 'Term 1 Report Card', 'Academic Year 2026', 'Published', '15 Sept 2026', '2.0 MB', TRUE, 1)
		RETURNING id`, f.parent).Scan(&reportID); err != nil {
		t.Fatalf("report card: %v", err)
	}
	seed("home profile", `
		INSERT INTO parent_home_child_profiles (
			parent_user_id, child_key, is_claimable, tab_name, tab_grade, first_name, full_name,
			grade, school, grade_and_school, claim_source, claim_token, admission_no,
			avatar_asset, hero_photo_asset, status_badge, week_range, week_summary_title, week_summary_body,
			overall_completion, achievements_count, weekly_delta,
			teacher_heading, teacher_name, teacher_role, teacher_avatar_asset, teacher_duration, teacher_quote,
			home_tips_subtitle, home_tips_json, subjects_json, upcoming_activities_json,
			recent_work_json, achievements_json, continue_reading_json, completed_reading_json, sort_order)
		VALUES ($1, 'grace', FALSE, 'Grace', 'Senior 2', 'Grace', 'Grace N.',
			'Senior 2', 'Family School', 'Senior 2 • Family School', 'Family link', '', '',
			'', '', 'Active Learner', '20 – 26 Oct 2026', 'A great week, Grace!', 'Completed 8 of 9 activities.',
			89, 3, '+12%', 'A message from the teacher', 'Ms. Sarah N.', 'Mathematics Teacher', '', '0:20', 'Great work!',
			'', '[]', '[]', '[]', '[]', '[]', '{}', '[]', 1)`, f.parent)

	keys := func(url, list string) []string {
		t.Helper()
		code, body := f.w.Call(f.parent, http.MethodGet, url, nil)
		if code != http.StatusOK {
			t.Fatalf("GET %s: %d %v", url, code, body)
		}
		out := []string{}
		for _, c := range body[list].([]any) {
			out = append(out, c.(map[string]any)["id"].(string))
		}
		return out
	}
	has := func(list []string, key string) bool {
		for _, k := range list {
			if k == key {
				return true
			}
		}
		return false
	}
	download := func() int {
		code, _ := f.w.Raw(f.parent, httptest.NewRequest(http.MethodGet, academicsURL+"report-cards/"+strconv.FormatInt(reportID, 10)+"/download/", nil))
		return code
	}
	academics := func() map[string]any {
		t.Helper()
		code, body := f.w.Call(f.parent, http.MethodGet, academicsURL+"?child_id=grace", nil)
		if code != http.StatusOK {
			t.Fatalf("academics: %d %v", code, body)
		}
		return body
	}

	// While the link stands the child is everywhere the portal lists children.
	if !has(keys(frameURL, "children"), "grace") || !has(keys(settingsURL, "children"), "grace") || !has(keys(homeURL, "children_profiles"), "grace") {
		t.Fatalf("a linked child is missing from the frame, Settings or the home")
	}
	if got := academics()["selected_child_id"]; got != "grace" {
		t.Fatalf("academics chose %v, want grace", got)
	}
	if code := download(); code != http.StatusOK {
		t.Fatalf("the linked child's report card: %d", code)
	}

	if code, body := f.decide(f.head, f.link, "decline"); code != http.StatusOK {
		t.Fatalf("end the link: %d %v", code, body)
	}

	for url, list := range map[string]string{frameURL: "children", settingsURL: "children", homeURL: "children_profiles"} {
		got := keys(url, list)
		if has(got, "grace") {
			t.Errorf("%s still lists the child after the link ended: %v", url, got)
		}
		if list == "children" && !has(got, "sample") {
			t.Errorf("%s lost a stored child who is no real learner: %v", url, got)
		}
	}
	page := academics()
	if page["selected_child_id"] == "grace" {
		t.Errorf("academics still opens the child after the link ended")
	}
	for _, s := range page["subjects"].([]any) {
		if int(s.(map[string]any)["score"].(float64)) == 90 {
			t.Errorf("academics still serves the child's marks: %v", page["subjects"])
		}
	}
	if code := download(); code != http.StatusNotFound {
		t.Errorf("the child's report card after the link ended: %d, want 404", code)
	}
	// The home's claim box takes a child's key as well as a code: it must not hand the stored profile back.
	if code, body := f.w.Call(f.parent, http.MethodPost, homeURL+"claim/", map[string]any{"token": "grace"}); code != http.StatusNotFound {
		t.Errorf("claiming the child by key after the link ended: %d %v, want 404", code, body)
	}
	if code, body := f.w.Call(f.parent, http.MethodGet, homeURL, nil); code != http.StatusOK || strings.Contains(strings.ToLower(strconv.Quote(toText(body))), "great week, grace") {
		t.Errorf("the home still carries the child's week: %d", code)
	}
}

// toText flattens a decoded answer so a test can look for words that must not be anywhere in it.
func toText(v any) string {
	switch x := v.(type) {
	case string:
		return x
	case map[string]any:
		var b strings.Builder
		for _, e := range x {
			b.WriteString(toText(e))
			b.WriteByte(' ')
		}
		return b.String()
	case []any:
		var b strings.Builder
		for _, e := range x {
			b.WriteString(toText(e))
			b.WriteByte(' ')
		}
		return b.String()
	}
	return ""
}
