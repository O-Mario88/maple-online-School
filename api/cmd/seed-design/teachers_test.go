package main

import (
	"encoding/json"
	"testing"
)

const sampleTeachers = `{
  "eyebrow": "For Teachers",
  "headline": {"lead": "Teach live, sell subjects", "pre": "and ", "accent": "get paid on Maple"},
  "sub": "Turn your teaching expertise into real impact.",
  "photo": {"$asset": "src/mock/images/teachers-hero.png"},
  "highlights": ["Reach global learners"],
  "cta": {"label": "Apply to Teach", "href": "/sign-up"},
  "second": null,
  "features": [{"icon": "store", "title": "Your Storefront", "body": "Showcase your expertise"}],
  "why": {"title": "Why teach on Maple?", "items": [{"icon": "globe", "title": "Bigger Reach", "body": "Uganda and beyond."}]},
  "steps": {"title": "How to get started", "items": [{"icon": "person", "title": "Apply", "body": "Tell us."}]},
  "testimonial": {"quote": "A global classroom.", "name": "Mr. Patrick M.", "role": "Mathematics Teacher", "photo": {"$asset": "src/mock/images/teachers-patrick.png"}, "verified": true},
  "join": {"title": "Join", "body": "Together.", "cta": {"label": "Apply to Teach Today", "href": "/sign-up"}}
}`

func TestTheSampleTeachersBecomesTheTeachersPage(t *testing.T) {
	p, assets, err := teachersFromExport(json.RawMessage(sampleTeachers))
	if err != nil {
		t.Fatal(err)
	}
	if p.Headline.Accent != "get paid on Maple" || p.Cta == nil || p.Cta.Href != "/sign-up" || p.Second != nil {
		t.Errorf("the hero's words and buttons: %+v", p)
	}
	if p.Photo == nil || *p.Photo != "teachers/teachers-hero.png" || assets["teachers/teachers-hero.png"] != "src/mock/images/teachers-hero.png" {
		t.Errorf("the hero photo is stored as a site image: %v %v", p.Photo, assets)
	}
	if q := p.Testimonial; q == nil || q.Photo == nil || *q.Photo != "teachers/teachers-patrick.png" || !q.Verified {
		t.Errorf("the teacher's words with their photo: %+v", q)
	}
	if len(assets) != 2 {
		t.Errorf("two pictures to store: %v", assets)
	}
	if p.Highlights[0] != "Reach global learners" || p.Features[0].Title != "Your Storefront" || p.Why.Items[0].Title != "Bigger Reach" ||
		p.Steps.Items[0].Title != "Apply" || p.Join.Cta.Label != "Apply to Teach Today" {
		t.Errorf("the rest of the page as the sample writes it: %+v", p)
	}
}

func TestTheSampleTeachersMayLeaveOutTheTestimonial(t *testing.T) {
	p, assets, err := teachersFromExport(json.RawMessage(`{"headline": {"lead": "Teach"}, "testimonial": null}`))
	if err != nil || p.Testimonial != nil || len(assets) != 0 {
		t.Errorf("no testimonial, no pictures: %+v %v %v", p, assets, err)
	}
}

func TestTheSampleTeachersMustHaveATitle(t *testing.T) {
	for _, raw := range []string{`{}`, `{"headline": {"lead": ""}}`, `[]`} {
		if _, _, err := teachersFromExport(json.RawMessage(raw)); err == nil {
			t.Errorf("%s: want an error", raw)
		}
	}
}
