package family

import (
	"context"
	"net/http"
	"testing"
)

const homeURL = "/api/v1/family/home/"

func TestParentHomeAndCrossSchoolClaim(t *testing.T) {
	f := newFamilies(t)
	ctx := context.Background()

	// Seed one linked child and one claimable child for f.parent.
	if _, err := f.w.Pool.Exec(ctx, `
		INSERT INTO parent_home_child_profiles (
			parent_user_id, child_key, is_claimable, tab_name, tab_grade, first_name, full_name,
			grade, school, grade_and_school, claim_source, claim_token, admission_no,
			avatar_asset, hero_photo_asset, status_badge, week_range, week_summary_title, week_summary_body,
			overall_completion, achievements_count, weekly_delta,
			teacher_heading, teacher_name, teacher_role, teacher_avatar_asset, teacher_duration, teacher_quote,
			home_tips_subtitle, home_tips_json, subjects_json, upcoming_activities_json,
			recent_work_json, achievements_json, continue_reading_json, completed_reading_json, sort_order
		) VALUES
		(
			$1, 'mary', FALSE, 'Mary N.', 'Primary 6', 'Mary', 'Mary N.',
			'Primary 6', 'Maple Online School', 'Primary 6 • Maple Online School', 'Platform Login Claim', 'MPL-8821', 'MOS-2026-0184',
			'parent-home/pdash-mary-avatar.jpg', 'parent-home/pdash-hero-mary.jpg', 'Active Learner', '20 – 26 Oct 2026', 'A great week, Mary!', 'Completed 8 of 9 activities.',
			89, 3, '+12%',
			'A message from Mary''s teacher', 'Ms. Sarah N.', 'Mathematics Teacher', 'parent-home/teacher-home-sarah.png', '0:00 / 0:20', 'Great work!',
			'Simple ways to support Mary at home.', '["Practice 10 minutes daily"]', '[{"id":"s1","subject":"Mathematics","score":"86%","delta":"+14%","color":"#1D4ED8","bg":"#EFF6FF","icon":"grid"}]', '[]',
			'[]', '[]', '{"title":"Fractions","meta":"Maths","progress":0.68,"percentLabel":"68%","thumb":"parent-home/lib-c-fractions.png"}', '[]', 1
		),
		(
			$1, 'amina', TRUE, 'Amina K.', 'Senior 2', 'Amina', 'Amina K.',
			'Senior 2', 'St. Mary''s College Kisubi', 'Senior 2 • St. Mary''s College Kisubi', 'QR Code Claim', 'A7K9M3D2', 'SMACK-2026-091',
			'parent-home/host-tile-amina.jpg', 'parent-home/host-tile-amina.jpg', 'Active Learner', '20 – 26 Oct 2026', 'Strong week, Amina!', 'Consistent work.',
			92, 5, '+15%',
			'A message from Amina''s teacher', 'Mr. Peter', 'Physics Teacher', 'parent-home/teacher-home-peter.png', '0:00 / 0:20', 'Excellent lab work!',
			'Support Amina at home.', '["Review lab notes"]', '[]', '[]',
			'[]', '[]', '{"title":"Physics","meta":"S2","progress":0.8,"percentLabel":"80%","thumb":"parent-home/lib-c-fractions.png"}', '[]', 2
		)`, f.parent); err != nil {
		t.Fatalf("seed home profiles: %v", err)
	}

	// 1. GET /api/v1/family/home/ returns 1 linked child and 1 claimable child.
	code, body := f.w.Call(f.parent, http.MethodGet, homeURL, nil)
	if code != http.StatusOK {
		t.Fatalf("get parent home: %d %v", code, body)
	}
	kids := body["children_profiles"].([]any)
	if len(kids) != 1 {
		t.Fatalf("want 1 linked child, got %d (%v)", len(kids), kids)
	}
	claimable := body["claimable_child"].(map[string]any)
	if claimable["id"] != "amina" {
		t.Errorf("want claimable_child amina, got %v", claimable)
	}

	// 2. Outsider parent cannot see or claim f.parent's claimable child.
	if code, _ := f.w.Call(f.outsiderParent, http.MethodPost, homeURL+"claim/", map[string]any{"token": "A7K9M3D2"}); code != http.StatusNotFound {
		t.Errorf("outsider claim: want 404, got %d", code)
	}

	// 3. Owner parent claims Amina using the 8-char code; Amina now appears in children_profiles!
	code, claimed := f.w.Call(f.parent, http.MethodPost, homeURL+"claim/", map[string]any{
		"token": "maple://claim/A7K9M3D2",
	})
	if code != http.StatusOK {
		t.Fatalf("claim child: %d %v", code, claimed)
	}
	if claimed["id"] != "amina" {
		t.Errorf("want claimed id amina, got %v", claimed)
	}

	code, after := f.w.Call(f.parent, http.MethodGet, homeURL, nil)
	if code != http.StatusOK {
		t.Fatalf("get after claim: %d", code)
	}
	if len(after["children_profiles"].([]any)) != 2 {
		t.Errorf("want 2 linked children after claim, got %d", len(after["children_profiles"].([]any)))
	}
}
