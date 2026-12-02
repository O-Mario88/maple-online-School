package main

import (
	"encoding/json"
	"testing"
)

const samplePricing = `{
  "eyebrow": "Pricing", "title": "Simple study passes for every", "highlight": "learner.", "sub": "Start free.",
  "photo": {"$asset": "src/mock/images/Pricing-Hero.jpg"},
  "points": [{"icon": "cap", "title": "Flexible & affordable", "detail": "Plans for every learner"}],
  "passes": {"title": "Study passes", "sub": "Cancel any time."},
  "plans": [
    {"id": "free", "name": "Free", "monthly": 0, "currency": "UGX", "popular": false, "blurb": "Try Maple.", "included": ["5 video lessons a month", "Shows ads"], "excluded": []},
    {"id": "pro", "name": "Pro Study Pass", "monthly": 90000, "currency": "UGX", "popular": true, "blurb": "Everything you need.", "included": ["Live classes"], "excluded": ["Private tutor"]}
  ],
  "also": [
    {"icon": "building", "title": "For schools", "text": "Per-learner pricing.", "href": "/schools", "link": "See school plans"},
    {"icon": "people", "title": "Family discount", "text": "15% off.", "href": null, "link": null}
  ],
  "questions": [{"question": "Can I try before I pay?", "answer": "Yes."}]
}`

func TestTheSamplePricingBecomesThePricingPage(t *testing.T) {
	p, assets, err := pricingFromExport(json.RawMessage(samplePricing))
	if err != nil {
		t.Fatal(err)
	}
	if p.Title != "Simple study passes for every" || p.Highlight != "learner." || p.Passes.Title != "Study passes" {
		t.Errorf("the hero and headings: %+v", p)
	}
	if p.Photo == nil || *p.Photo != "pricing/pricing-hero.jpg" || assets["pricing/pricing-hero.jpg"] != "src/mock/images/Pricing-Hero.jpg" {
		t.Errorf("the hero picture becomes a site image: %v %v", p.Photo, assets)
	}
	if p.Free.Name != "Free" || len(p.Free.Included) != 2 || p.Free.Included[1] != "Shows ads" {
		t.Errorf("the free card: %+v", p.Free)
	}
	if len(p.Plans) != 1 || p.Plans[0].ID != "pro" || p.Plans[0].Blurb != "Everything you need." || p.Plans[0].Excluded[0] != "Private tutor" {
		t.Errorf("each pass's words, matched to its plan by id (its price stays with the plan): %+v", p.Plans)
	}
	if len(p.Points) != 1 || len(p.Questions) != 1 || p.Questions[0].Answer != "Yes." {
		t.Errorf("the value points and questions: %+v", p)
	}
	if len(p.Also) != 2 || p.Also[0].Href == nil || *p.Also[0].Href != "/schools" || p.Also[1].Href != nil {
		t.Errorf("the also-on-Maple cards: %+v", p.Also)
	}
}

func TestTheSamplePricingMustHaveAFreeCardAndPasses(t *testing.T) {
	for _, raw := range []string{
		`{}`,
		`{"title": "x", "plans": [{"id": "pro", "included": ["Live classes"]}]}`,
		`{"title": "x", "plans": [{"id": "free", "name": "Free", "included": ["Lessons"]}]}`,
		`{"title": "x", "plans": [{"id": "free", "name": "Free", "included": ["Lessons"]}, {"id": "pro", "included": []}]}`,
	} {
		if _, _, err := pricingFromExport(json.RawMessage(raw)); err == nil {
			t.Errorf("%s: want an error", raw)
		}
	}
}
