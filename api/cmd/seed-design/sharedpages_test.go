package main

import "testing"

func TestExtractClassroomAssetURL(t *testing.T) {
	seen := map[string]struct{}{}
	got := extractAssetURL(map[string]any{"$asset": "assets/images/mock/class-stage.jpg"}, "classroom", seen)
	if got != "/api/v1/site/assets/classroom/class-stage.jpg" {
		t.Fatalf("unexpected classroom asset url: %q", got)
	}
	if len(seen) != 1 {
		t.Fatalf("expected 1 collected asset, got %d", len(seen))
	}
}
