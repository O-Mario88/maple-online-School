package main

import (
	"encoding/json"
	"strings"
	"testing"
	"time"
)

const sampleLanding = `{
  "eyebrow": "Learning without borders",
  "heroPhoto": {"$asset": "src/mock/images/home-hero-wide.png"},
  "heroFrame": {"w": 916, "h": 513, "left": 620, "phoneX": 150, "phoneW": 528},
  "headline": {"lead": "A global online school", "pre": "for a ", "accent": "brighter future."},
  "sub": "World-class education.",
  "curricula": [{"code": "IB", "region": "International", "badge": {"$asset": "src/mock/images/home-badge-ib.png"}}],
  "trust": [{"label": "Certified teachers", "icon": "person", "color": "#1D5A6E"}],
  "stats": [
    {"value": "1M+", "label": "Active Learners", "icon": "person", "color": "#159947"},
    {"value": "10K+", "label": "Expert Teachers", "icon": "people", "color": "#B8C6D8"},
    {"value": "500+", "label": "Schools & Institutions", "icon": "school", "color": "#D97706"},
    {"value": "150+", "label": "Countries", "icon": "globe", "color": "#2D4A6E"}
  ],
  "stickyNote": {"$asset": "src/mock/images/home-sticky.png"},
  "story": true,
  "liveClasses": [
    {"id": "lc1", "photo": {"$asset": "src/mock/images/home-live-1.jpg"}, "face": {"$asset": "src/mock/images/home-teacher-1.png"},
     "subject": "Mathematics Revision", "board": "IGCSE", "level": "Year 10", "teacher": "Mr. Daniel Okello", "learners": 128, "status": "live", "startsIn": ""},
    {"id": "lc4", "photo": {"$asset": "src/mock/images/home-live-4.jpg"}, "face": {"$asset": "src/mock/images/home-teacher-4.png"},
     "subject": "Chemistry Practicals", "board": "WAEC", "level": "SS2", "teacher": "Mr. Ahmed Hassan", "learners": 312, "status": "soon", "startsIn": "14 min"}
  ],
  "sampleLesson": {
    "title": "Introduction to the Pythagorean Theorem",
    "photo": {"$asset": "src/mock/images/home-sample-video.jpg"},
    "questions": [{"text": "If a = 3 and b = 4, what is c?", "options": ["5", "6"], "answer": 0}],
    "trophy": {"$asset": "src/mock/images/home-trophy.png"},
    "results": ["See your score"],
    "firstPicked": true,
    "copy": {"heading": "Experience a real lesson", "intro": "Watch a short lesson.", "points": [{"label": "Instant feedback", "icon": "check", "color": "#3E7A97"}],
             "perfect": "Perfect.", "partial": "Good start.", "finish": "Save my results"}
  }
}`

func TestTheSampleHomepageBecomesSiteContent(t *testing.T) {
	now := time.Date(2026, 12, 1, 9, 0, 0, 0, time.UTC)
	h, err := homeFromLanding(json.RawMessage(sampleLanding), now)
	if err != nil {
		t.Fatal(err)
	}
	c := h.content
	if c.Hero.Asset != "home/home-hero-wide.png" || c.Hero.Frame.PhoneX != 150 || c.StickyNote != "home/home-sticky.png" {
		t.Errorf("hero and sticky note as site images: %+v", c.Hero)
	}
	if len(c.Curricula) != 1 || c.Curricula[0].Badge != "home/home-badge-ib.png" || c.Trust[0].Label != "Certified teachers" {
		t.Errorf("the design's curricula and trust points: %+v %+v", c.Curricula, c.Trust)
	}
	// The design's four figure cards become the four counted metrics, in order, with their words.
	metrics := []string{}
	for _, s := range c.Stats {
		metrics = append(metrics, s.Metric+"/"+s.Label)
	}
	if got, want := strings.Join(metrics, " "), "learners/Active Learners teachers/Expert Teachers schools/Schools & Institutions countries/Countries"; got != want {
		t.Errorf("stats: %s, want %s", got, want)
	}
	// No film or lesson video exists, so none is stored; the poster is kept for when one does.
	if c.StoryVideoURL != nil || c.Lesson.VideoURL != nil || c.Lesson.Poster == nil || *c.Lesson.Poster != "home/home-sample-video.jpg" {
		t.Errorf("film and lesson video: %+v", c.Lesson)
	}
	if !c.Lesson.FirstPicked || c.Lesson.Copy.Finish != "Save my results" || c.Lesson.Trophy != "home/home-trophy.png" {
		t.Errorf("the lesson as designed: %+v", c.Lesson)
	}
	if len(h.assets) != 9 {
		t.Errorf("every image the homepage draws, once each: %v", h.assets)
	}
	if len(h.classes) != 2 {
		t.Fatalf("the live class cards: %+v", h.classes)
	}
	live, soon := h.classes[0], h.classes[1]
	if live.title != "Mathematics Revision" || live.board != "IGCSE" || live.level != "Year 10" || live.host != "Mr. Daniel Okello" ||
		live.photo != "home/home-live-1.jpg" || live.face != "home/home-teacher-1.png" || !live.startsAt.Before(now) {
		t.Errorf("a live class under way now: %+v", live)
	}
	if !soon.startsAt.Equal(now.Add(14 * time.Minute)) {
		t.Errorf("a class starting in 14 minutes: %v", soon.startsAt)
	}
}
