package main

import "testing"

func TestExtractLearnerAssetURL(t *testing.T) {
	seen := map[string]struct{}{}
	got := extractAssetURL(map[string]any{"$asset": "assets/images/mock/learner-daniel.jpg"}, "learner", seen)
	if got != "/api/v1/site/assets/learner/learner-daniel.jpg" {
		t.Fatalf("unexpected asset url: %q", got)
	}
	if len(seen) != 1 {
		t.Fatalf("expected 1 collected asset, got %d", len(seen))
	}
}
