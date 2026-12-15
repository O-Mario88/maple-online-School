package main

import "testing"

func TestRewriteSharedAssets(t *testing.T) {
	in := map[string]any{
		"teacherPhoto": map[string]any{"$asset": "assets/images/mock/tutor-1.jpg"},
		"students": []any{
			map[string]any{"photo": map[string]any{"$asset": "assets/images/mock/stu-1.png"}},
		},
	}
	seen := map[string]struct{}{}
	out := rewriteSharedAssets(in, seen).(map[string]any)
	if out["teacherPhoto"] != "/api/v1/site/assets/classroom/tutor-1.jpg" {
		t.Fatalf("unexpected teacherPhoto: %v", out["teacherPhoto"])
	}
	if len(seen) != 2 {
		t.Fatalf("expected 2 classroom assets, got %d", len(seen))
	}
}
