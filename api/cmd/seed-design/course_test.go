package main

import (
	"encoding/json"
	"testing"
)

const sampleCourse = `{
  "slug": "complete-mathematics-primary-7", "badge": "Bestseller",
  "title": "Complete Mathematics for Primary 7 (2024 Curriculum)", "sub": "Master every key Primary 7 concept.",
  "rating": 4.8, "reviews": 2340, "learners": 12540, "hours": 40, "tags": ["UNEB (Uganda)", "Primary 7"],
  "trailer": {"photo": {"$asset": "src/mock/images/course-trailer.jpg"}, "length": "2:30", "board": ["Fractions"]},
  "plans": [{"key": "self", "label": "Self-paced", "priceUGX": 120000, "wasUGX": 160000},
            {"key": "school", "label": "Institution", "priceUGX": 95000, "wasUGX": 0}],
  "includes": ["40+ video lessons"],
  "features": [{"title": "Curriculum aligned", "detail": "UNEB 2024", "icon": "map"}],
  "outcomes": [{"title": "Problem solving", "detail": "Apply ideas.", "icon": "sparkle"}],
  "outline": [{"title": "Numbers", "hours": 5, "lessonCount": 12,
               "lessons": [{"title": "Place value", "items": [{"title": "Video: big numbers", "kind": "video", "mins": 12}]}]},
              {"title": "Fractions", "hours": 4, "lessonCount": 10, "lessons": []}],
  "totals": {"modules": 12, "lessons": 86, "hours": 40},
  "ratingBars": [0.78, 0.16, 0.04, 0.01, 0.01],
  "reviewList": [{"name": "Nakato Sarah", "when": "2 weeks ago", "stars": 5, "text": "The fractions videos are so clear."}],
  "sample": {"minutes": 5, "questions": [{"text": "3/4 + 2/3?", "options": ["5/7", "17/12"], "answer": 1, "why": "Use 12."}]}
}`

func TestTheSampleCourseBecomesACoursePage(t *testing.T) {
	c, err := courseFromExport(json.RawMessage(sampleCourse))
	if err != nil {
		t.Fatal(err)
	}
	if c.slug != "complete-mathematics-primary-7" || c.title != "Complete Mathematics for Primary 7 (2024 Curriculum)" || c.badge != "Bestseller" || c.hours != 40 {
		t.Errorf("the course as the design shows it: %+v", c)
	}
	if c.trailer != "course/course-trailer.jpg" || c.assets["course/course-trailer.jpg"] != "src/mock/images/course-trailer.jpg" {
		t.Errorf("the trailer picture: %q %v", c.trailer, c.assets)
	}
	var plans []map[string]any
	if err := json.Unmarshal(c.plans, &plans); err != nil || len(plans) != 2 || plans[0]["price_ugx"] != float64(120000) ||
		plans[0]["was_ugx"] != float64(160000) || plans[1]["was_ugx"] != nil {
		t.Errorf("plans in shillings, no old price where there is none: %s %v", c.plans, err)
	}
	var outline []map[string]any
	if err := json.Unmarshal(c.outline, &outline); err != nil || len(outline) != 2 || outline[0]["lesson_count"] != float64(12) {
		t.Errorf("the outline with each module's lesson count: %s %v", c.outline, err)
	}
	// The design's totals, learner count and rating bars are not stored: the API counts them.
	if len(c.reviews) != 1 || c.reviews[0].learner != "Nakato Sarah" || c.reviews[0].stars != 5 || c.reviews[0].text != "The fractions videos are so clear." {
		t.Errorf("written reviews become real reviews: %+v", c.reviews)
	}
}
