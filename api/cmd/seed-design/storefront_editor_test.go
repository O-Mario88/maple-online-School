package main

import (
	"encoding/json"
	"strings"
	"testing"
)

const sampleEditor = `{
  "avatar": {"$asset": "assets/images/mock/teacher-home-sarah.png"},
  "bannerTeacher": {"$asset": "assets/images/mock/teacher-home-sarah.png"},
  "displayName": "Sarah N.", "username": "sarahn", "roleTitle": "Mathematics Teacher & Online Tutor",
  "rating": "4.9", "reviewsCount": 128, "bio": "Passionate about making mathematics simple.",
  "timezone": "East Africa Time (EAT)", "introVideoUrl": "https://maple.school/videos/sarah-intro.mp4",
  "tutoring": {"priceMinor": 40000, "currency": "UGX", "minutes": 60, "available": true},
  "studentsCount": 102,
  "reviews": [{"learner": "Mary N.", "rating": 5, "text": "So clear.", "at": "2026-12-01T10:00:00Z"}],
  "subjects": [
    {"id": "sub-1", "title": "O-Level Mathematics", "description": "Exam preparation.", "tags": ["O-Level"], "icon": "chart", "featured": true},
    {"id": "sub-2", "title": "Lower Secondary Maths", "description": "Foundations.", "tags": ["Foundation"], "icon": "grid", "featured": true}
  ],
  "tutoringHours": [
    {"day": "Mon", "start": "3:00 PM", "end": "8:00 PM"}, {"day": "Tue", "start": "3:00 PM", "end": "8:00 PM"},
    {"day": "Wed", "start": "3:00 PM", "end": "8:00 PM"}, {"day": "Thu", "start": "3:00 PM", "end": "8:00 PM"},
    {"day": "Fri", "start": "3:00 PM", "end": "8:00 PM"}, {"day": "Sat", "start": "9:00 AM", "end": "5:00 PM"},
    {"day": "Sun", "start": null, "end": null}
  ],
  "promotion": {"status": "Active", "title": "10% Off First Class", "discountPercent": 10, "description": "Your first session.", "validRange": "1 Oct – 31 Dec 2026"}
}`

func TestStorefrontEditorFromExport(t *testing.T) {
	e, err := storefrontEditorFromExport(json.RawMessage(sampleEditor))
	if err != nil {
		t.Fatal(err)
	}
	if e.handle != "sarahn" || e.title != "Mathematics Teacher & Online Tutor" || e.avatar != "storefront-editor/teacher-home-sarah.png" ||
		e.assets[e.avatar] != "assets/images/mock/teacher-home-sarah.png" || e.videoURL == "" {
		t.Errorf("who the teacher is: %+v", e)
	}
	if e.price != 40000 || e.minutes != 60 || !e.available {
		t.Errorf("the tutoring offer: %d %d %v", e.price, e.minutes, e.available)
	}
	// 4.9 from 128 reviews is 627 stars in all.
	if e.students != 102 || e.reviewCount != 128 || e.stars != 627 {
		t.Errorf("the figures: %d learners, %d reviews, %d stars", e.students, e.reviewCount, e.stars)
	}
	c := e.config
	if c.DisplayName != "Sarah N." || len(c.Subjects) != 2 || c.Subjects[0].Tone != "blue" || c.Subjects[1].Tone != "warning" {
		t.Errorf("the featured subjects: %+v", c.Subjects)
	}
	if len(c.TutoringHours) != 7 || !c.TutoringHours[0].Available || c.TutoringHours[6].Available || c.TutoringHours[6].Start != nil {
		t.Errorf("the tutoring hours: %+v", c.TutoringHours)
	}
	if len(c.Promotions) != 1 || !c.Promotions[0].Active || c.Promotions[0].DiscountPercent != 10 {
		t.Errorf("the promotion: %+v", c.Promotions)
	}
	if len(e.reviews) != 1 || e.reviews[0].learner != "Mary N." || e.reviews[0].stars != 5 || e.reviews[0].at.Day() != 1 {
		t.Errorf("the reviews: %+v", e.reviews)
	}

	// The editor saves what it reads back: the same keys as the app's editor_config.
	raw, _ := json.Marshal(c)
	for _, key := range []string{`"display_name"`, `"tutoring_hours"`, `"discount_percent"`, `"valid_range"`, `"start":null`} {
		if !strings.Contains(string(raw), key) {
			t.Errorf("editor_config has no %s: %s", key, raw)
		}
	}
}

func TestStorefrontEditorFromExportRefusesWhatItCannotStore(t *testing.T) {
	for name, edit := range map[string][2]string{
		"no username":      {`"username": "sarahn"`, `"username": ""`},
		"six days":         {`{"day": "Sun", "start": null, "end": null}`, ``},
		"too few reviews":  {`"reviewsCount": 128`, `"reviewsCount": 0`},
		"a bad review day": {`"at": "2026-12-01T10:00:00Z"`, `"at": "1 Dec"`},
	} {
		raw := strings.Replace(sampleEditor, edit[0], edit[1], 1)
		if name == "six days" {
			raw = strings.Replace(raw, `{"day": "Sat", "start": "9:00 AM", "end": "5:00 PM"},`, `{"day": "Sat", "start": "9:00 AM", "end": "5:00 PM"}`, 1)
		}
		if _, err := storefrontEditorFromExport(json.RawMessage(raw)); err == nil {
			t.Errorf("%s: want an error", name)
		}
	}
}
