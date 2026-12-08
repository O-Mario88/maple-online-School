package main

import (
	"encoding/json"
	"testing"
)

const sampleSchoolAdmin = `{
  "institutionPricing": {
    "hero": {"$asset": "assets/images/mock/schools-hero-phone.jpg"},
    "campus": {"$asset": "assets/images/mock/sn-school-lakeview.png"},
    "eyebrow": "For Educational Institutions", "title": "One Platform.", "sub": "Teach and grow.",
    "trust": [{"icon": "shield", "label": "Verified & Secure"}],
    "advantage": [{"icon": "screen", "title": "A complete digital school", "sub": "Classrooms."}],
    "pillars": [{"icon": "cap", "label": "Teaching & Learning"}],
    "oneOf": ["One school environment"],
    "network": ["Verified school profile"],
    "steps": [{"title": "Choose a plan", "sub": "Nothing is charged yet."}],
    "faqs": [{"q": "Own logo?", "a": "Yes."}]
  },
  "planVersions": [
    {"planId": "launch", "version": "2026-11", "name": "Maple Launch", "priceUGX": 1500000, "learners": 300, "allowances": {"liveSessions": 40, "storageGB": 150, "streamingGB": 100}, "effective": "2026-11-01"},
    {"planId": "growth", "version": "2026-11", "name": "Maple Growth", "priceUGX": 3500000, "learners": 700, "allowances": {"liveSessions": 100, "storageGB": 300, "streamingGB": 200}, "effective": "2026-11-01"}
  ],
  "planCards": [
    {"planId": "launch", "icon": "rocket", "tagline": "Smaller institutions.", "features": ["Complete digital school"], "cta": "Get Launch", "popular": false},
    {"planId": "growth", "icon": "chart", "tagline": "More capacity.", "lead": "Everything in Launch, plus:", "features": ["Priority support"], "cta": "Get Growth", "popular": true}
  ],
  "comparison": [
    {"title": "Live Classes", "rows": [["Live classes", "Starter", "Expanded"], ["Multi-campus", false, true]]}
  ]
}`

func TestTheSampleSchoolPlansBecomeTheSchoolsPricingPage(t *testing.T) {
	p, assets, err := schoolsPricingFromExport(json.RawMessage(sampleSchoolAdmin))
	if err != nil {
		t.Fatal(err)
	}
	if p.Title != "One Platform." || len(p.OneOf) != 1 || len(p.FAQs) != 1 || p.FAQs[0].A != "Yes." {
		t.Errorf("the page's words: %+v", p.SchoolsPricingWords)
	}
	if p.Hero == nil || *p.Hero != "schools-pricing/schools-hero-phone.jpg" || assets[*p.Hero] != "assets/images/mock/schools-hero-phone.jpg" {
		t.Errorf("the hero becomes a site image: %v %v", p.Hero, assets)
	}
	if p.Campus == nil || assets[*p.Campus] != "assets/images/mock/sn-school-lakeview.png" {
		t.Errorf("the campus picture becomes a site image: %v %v", p.Campus, assets)
	}
	if len(p.Plans) != 2 {
		t.Fatalf("both plans: %+v", p.Plans)
	}
	g := p.Plans[1]
	if g.PlanID != "growth" || g.PriceMinor != 350000000 || g.Currency != "UGX" || g.Learners != 700 || g.LiveSessions != 100 ||
		g.StreamingGB != 200 || g.Effective != "2026-11-01" || g.Tagline != "More capacity." || g.Lead == nil || !g.Popular {
		t.Errorf("a plan joins its published version (price in minor units) with its card's words: %+v", g)
	}
	if p.Plans[0].Lead != nil {
		t.Errorf("Launch has no lead line: %v", *p.Plans[0].Lead)
	}
	rows := p.Comparison[0].Rows
	if rows[0].Feature != "Live classes" || !rows[0].Cells[0].Included || rows[0].Cells[0].Text == nil || *rows[0].Cells[0].Text != "Starter" {
		t.Errorf("a cell with words is included with them: %+v", rows[0])
	}
	if rows[1].Cells[0].Included || rows[1].Cells[0].Text != nil || !rows[1].Cells[1].Included {
		t.Errorf("a yes or no cell: %+v", rows[1])
	}
}

func TestASampleSchoolPlanNeedsItsCard(t *testing.T) {
	var raw map[string]any
	if err := json.Unmarshal([]byte(sampleSchoolAdmin), &raw); err != nil {
		t.Fatal(err)
	}
	raw["planCards"] = raw["planCards"].([]any)[:1]
	body, _ := json.Marshal(raw)
	if _, _, err := schoolsPricingFromExport(body); err == nil {
		t.Error("a published version with no card to describe it is refused")
	}
}
