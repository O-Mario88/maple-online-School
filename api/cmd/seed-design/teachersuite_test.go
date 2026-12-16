package main

import "testing"

func TestExtractTeacherAssetURL(t *testing.T) {
	seen := map[string]struct{}{}
	got := extractAssetURL(map[string]any{"$asset": "assets/images/mock/teacher-home-sarah.png"}, "teacher", seen)
	if got != "/api/v1/site/assets/teacher/teacher-home-sarah.png" {
		t.Fatalf("unexpected teacher asset url: %q", got)
	}
	if len(seen) != 1 {
		t.Fatalf("expected 1 collected asset, got %d", len(seen))
	}
}
