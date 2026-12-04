package main

import (
	"encoding/json"
	"testing"
)

const sampleAbout = `{
  "eyebrow": "About Maple Online School",
  "headline": {"lead": "Quality education.", "pre": "Real progress. ", "accent": "A brighter future."},
  "sub": "Great teachers.",
  "photo": {"$asset": "src/mock/images/about-hero.png"},
  "cta": {"label": "Start Free Trial", "href": "/sign-up"},
  "second": null,
  "stats": [{"metric": "learners", "value": "50,000+", "label": "Learners", "icon": "cap"}],
  "mission": {"title": "Our Mission", "body": "Exam-ready learning."},
  "vision": {"title": "Our Vision", "body": "Every learner."},
  "values": {"title": "Our Values", "items": [{"label": "Learner First", "icon": "people"}]},
  "impact": {"eyebrow": "Our Impact & Reach", "title": "Expanding access", "body": "Across Africa.", "map": {"$asset": "src/mock/images/about-globe.png"}, "link": null},
  "why": {"eyebrow": "Why Maple", "cards": [{"icon": "screen", "title": "Flexible", "body": "Anytime."}]},
  "partners": {"title": "Partners", "items": [
    {"name": "UNEB", "detail": "Uganda National Examinations Board", "logo": {"$asset": "src/mock/images/about-partner-uneb.png"}, "wordmark": false},
    {"name": "A board", "detail": "", "logo": null, "wordmark": true}
  ], "link": null},
  "join": {"title": "Join", "body": "Be part of it.", "cta": {"label": "Get Started Today", "href": "/sign-up"}}
}`

func TestTheSampleAboutBecomesTheAboutPage(t *testing.T) {
	a, assets, err := aboutFromExport(json.RawMessage(sampleAbout))
	if err != nil {
		t.Fatal(err)
	}
	if a.Headline.Accent != "A brighter future." || a.Cta == nil || a.Cta.Href != "/sign-up" || a.Second != nil {
		t.Errorf("the hero's words and buttons: %+v", a)
	}
	if a.Photo == nil || *a.Photo != "about/about-hero.png" || assets["about/about-hero.png"] != "src/mock/images/about-hero.png" {
		t.Errorf("the hero photo is stored as a site image: %v %v", a.Photo, assets)
	}
	if len(a.Stats) != 1 || a.Stats[0].Metric != "learners" || a.Stats[0].Label != "Learners" || a.Stats[0].Icon != "cap" {
		t.Errorf("each stat keeps what Maple counts for it, never the sample's figure: %+v", a.Stats)
	}
	if a.Impact.Map == nil || *a.Impact.Map != "about/about-globe.png" || assets["about/about-globe.png"] == "" {
		t.Errorf("the reach panel's map: %+v", a.Impact)
	}
	if p := a.Partners.Items; len(p) != 2 || p[0].Logo == nil || *p[0].Logo != "about/about-partner-uneb.png" || p[1].Logo != nil || !p[1].Wordmark {
		t.Errorf("the partners with their logos: %+v", p)
	}
	if len(assets) != 3 {
		t.Errorf("three pictures to store: %v", assets)
	}
	if a.Mission.Title != "Our Mission" || a.Values.Items[0].Label != "Learner First" || a.Why.Cards[0].Title != "Flexible" || a.Join.Cta.Label != "Get Started Today" {
		t.Errorf("the rest of the page as the sample writes it: %+v", a)
	}
}

func TestTheSampleAboutMustHaveATitle(t *testing.T) {
	for _, raw := range []string{`{}`, `{"headline": {"lead": ""}}`, `[]`} {
		if _, _, err := aboutFromExport(json.RawMessage(raw)); err == nil {
			t.Errorf("%s: want an error", raw)
		}
	}
}
