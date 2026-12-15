package main

import "testing"

func TestRewriteLearnerAssets(t *testing.T) {
	in := map[string]any{
		"avatar": map[string]any{"$asset": "assets/images/mock/learner-daniel.jpg"},
		"icons":  []any{map[string]any{"$asset": "assets/images/mock/proj-icon.png"}},
	}
	seen := map[string]struct{}{}
	out := rewriteLearnerAssets(in, seen).(map[string]any)
	if out["avatar"] != "/api/v1/site/assets/learner/learner-daniel.jpg" {
		t.Fatalf("unexpected avatar: %v", out["avatar"])
	}
	if len(seen) != 2 {
		t.Fatalf("expected 2 assets, got %d", len(seen))
	}
}
