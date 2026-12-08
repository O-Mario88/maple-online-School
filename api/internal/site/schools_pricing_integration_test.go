package site

import (
	"context"
	"net/http"
	"testing"
)

const schoolsPricingBody = `{
  "eyebrow": "For Educational Institutions",
  "title": "One Platform. Your Complete Digital School.",
  "sub": "Teach, manage, connect and grow your school.",
  "hero": "test/schools-hero.png",
  "campus": "test/campus.png",
  "trust": [{"icon": "shield", "label": "Verified & Secure"}],
  "advantage": [{"icon": "screen", "title": "A complete digital school", "sub": "Classrooms and more."}],
  "pillars": [{"icon": "cap", "label": "Teaching & Learning"}],
  "one_of": ["One school environment"],
  "network": ["Verified school profile"],
  "steps": [{"title": "Choose a plan", "sub": "Nothing is charged yet."}],
  "faqs": [{"q": "Can my school use its own logo?", "a": "Yes."}],
  "plans": [
    {"plan_id": "launch", "version": "2026-11", "name": "Maple Launch", "price_minor": 150000000, "currency": "UGX", "learners": 300,
     "live_sessions": 40, "storage_gb": 150, "streaming_gb": 100, "effective": "2026-11-01",
     "icon": "rocket", "tagline": "For smaller institutions.", "features": ["Complete digital school"], "cta": "Get Launch", "popular": false},
    {"plan_id": "growth", "version": "2026-11", "name": "Maple Growth", "price_minor": 350000000, "currency": "UGX", "learners": 700,
     "live_sessions": 100, "storage_gb": 300, "streaming_gb": 200, "effective": "2026-11-01",
     "icon": "chart", "tagline": "More capacity.", "lead": "Everything in Launch, plus:", "features": ["Priority support"], "cta": "Get Growth", "popular": true}
  ],
  "comparison": [
    {"title": "Live Classes", "rows": [
      {"feature": "Live classes", "cells": [{"included": true, "text": "Starter"}, {"included": true, "text": "Expanded"}]},
      {"feature": "Multi-campus", "cells": [{"included": false, "text": null}, {"included": true, "text": null}]},
      {"feature": "A row with a missing plan", "cells": [{"included": true, "text": null}]}
    ]}
  ]
}`

func TestTheSchoolsPricingPageComesFromTheDatabase(t *testing.T) {
	w := newWorld(t)
	ctx := context.Background()
	clear := func() {
		_, _ = w.Pool.Exec(context.Background(), `DELETE FROM site_content WHERE key = 'schools-pricing'`)
	}
	clear()
	t.Cleanup(clear)

	if code, _ := w.Call(0, http.MethodGet, "/api/v1/site/schools/pricing/", nil); code != http.StatusNotFound {
		t.Fatalf("before Maple publishes the school plans: want 404, got %d", code)
	}
	if _, err := w.Pool.Exec(ctx, `INSERT INTO site_content (key, body) VALUES ('schools-pricing', $1)`, schoolsPricingBody); err != nil {
		t.Fatal(err)
	}

	code, page := w.Call(0, http.MethodGet, "/api/v1/site/schools/pricing/", nil)
	if code != http.StatusOK {
		t.Fatalf("a visitor reads the school plans without signing in: %d %v", code, page)
	}
	if page["title"] != "One Platform. Your Complete Digital School." || page["hero_url"] != AssetPrefix+"test/schools-hero.png" || page["campus_url"] != AssetPrefix+"test/campus.png" {
		t.Errorf("the hero and its pictures as URLs: %v", page)
	}
	plans := page["plans"].([]any)
	if len(plans) != 2 {
		t.Fatalf("both published plans: %v", plans)
	}
	growth := plans[1].(map[string]any)
	if growth["plan_id"] != "growth" || growth["price_minor"] != float64(350000000) || growth["learners"] != float64(700) ||
		growth["live_sessions"] != float64(100) || growth["lead"] != "Everything in Launch, plus:" || growth["popular"] != true {
		t.Errorf("a plan carries its published price, allowances and words: %v", growth)
	}
	if launch := plans[0].(map[string]any); launch["lead"] != nil {
		t.Errorf("the first plan has no lead line: %v", launch["lead"])
	}
	rows := page["comparison"].([]any)[0].(map[string]any)["rows"].([]any)
	if len(rows) != 2 {
		t.Fatalf("a comparison row without a cell for every plan is left out: %v", rows)
	}
	if cells := rows[1].(map[string]any)["cells"].([]any); cells[0].(map[string]any)["included"] != false {
		t.Errorf("a plan without the feature: %v", cells)
	}
	for _, key := range []string{"trust", "advantage", "pillars", "one_of", "network", "steps", "faqs"} {
		if list, ok := page[key].([]any); !ok || len(list) != 1 {
			t.Errorf("%s: %v", key, page[key])
		}
	}
}
