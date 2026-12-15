package main

import "testing"

func TestRewriteTeacherAssets(t *testing.T) {
	in := map[string]any{
		"avatar": map[string]any{"$asset": "assets/images/mock/tutor-sarah.png"},
		"rows": []any{
			map[string]any{"photo": map[string]any{"$asset": "assets/images/mock/s1.jpg"}, "name": "Daniel"},
		},
	}
	seen := map[string]struct{}{}
	out := rewriteTeacherAssets(in, seen).(map[string]any)
	if out["avatar"] != "/api/v1/site/assets/teacher/tutor-sarah.png" {
		t.Fatalf("unexpected avatar: %v", out["avatar"])
	}
	rows := out["rows"].([]any)
	first := rows[0].(map[string]any)
	if first["photo"] != "/api/v1/site/assets/teacher/s1.jpg" {
		t.Fatalf("unexpected row photo: %v", first["photo"])
	}
	if len(seen) != 2 {
		t.Fatalf("expected 2 assets collected, got %d", len(seen))
	}
}
