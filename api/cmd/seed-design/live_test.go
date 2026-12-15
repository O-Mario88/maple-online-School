package main

import (
	"encoding/json"
	"testing"
	"time"
)

const sampleLive = `{
  "slug": "p7-maths-revision-bootcamp", "photo": {"$asset": "src/mock/images/live-hero-wide.png"}, "badge": "Live bootcamp",
  "breadcrumb": ["Live Classes", "UNEB (Uganda)", "Mathematics"],
  "title": {"lead": "Primary 7 Mathematics", "accent": "Revision Bootcamp"},
  "sub": "Master exam techniques.", "startUTC": 1794034800000, "minutes": 120,
  "when": {"day": "Saturday, Nov 7, 2026", "time": "10:00 AM – 12:00 PM EAT"},
  "where": {"title": "Live on Maple", "detail": "Interactive Classroom"},
  "level": {"title": "Primary 7", "detail": "UNEB (Uganda)"},
  "booked": 82, "capacity": 100, "priceUGX": 40000, "wasUGX": 60000,
  "access": "One-time access · Includes recording + materials",
  "perks": [{"label": "30-day access\nto recording", "short": "30-day\nrecording", "icon": "clock"}],
  "features": [{"title": "Past paper practice", "detail": "With marking guidance", "icon": "clipboard", "fg": "#0F7A38", "bg": "#E7F6EC"},
               {"title": "Exam techniques", "detail": "Tips", "icon": "sparkle", "fg": "#DC3545", "bg": "#FDECEE"}],
  "about": "An intensive revision bootcamp.", "aboutPoints": ["Frequently tested topics"], "forWho": "Primary 7 learners.",
  "syllabus": [{"title": "Fractions", "detail": "Simplify.", "icon": "sparkle", "fg": "#F97316", "bg": "#FEF3E2", "minutes": 20},
               {"title": "Number operations", "detail": "Key methods.", "icon": "grid", "fg": "#2D4A6E", "bg": "#EEF2F7", "minutes": 20}],
  "teacher": {"name": "Ms. Sarah Kimani", "handle": "sarah-kimani"},
  "more": [{"title": "English P7 Revision Bootcamp", "when": "Sat, Nov 14 • 10:00 AM", "priceUGX": 40000, "seats": 88, "status": "live",
            "photo": {"$asset": "src/mock/images/live-more-1.png"}},
           {"title": "Mathematics Exam Techniques", "when": "Sat, Nov 21 • 10:00 AM", "priceUGX": 30000, "seats": 53, "status": "soon",
            "photo": {"$asset": "src/mock/images/live-more-3.png"}}]
}`

func TestTheSampleLiveClassBecomesABootcampPage(t *testing.T) {
	// Monday 30 November 2026, 09:00 in Kampala: the sample's Saturday 7 November has passed.
	now := time.Date(2026, 11, 30, 9, 0, 0, 0, kampala)
	l, err := liveFromExport(json.RawMessage(sampleLive), now)
	if err != nil {
		t.Fatal(err)
	}
	if l.slug != "p7-maths-revision-bootcamp" || l.title != "Primary 7 Mathematics Revision Bootcamp" || l.accent != "Revision Bootcamp" ||
		l.subject != "Mathematics" || l.host != "Ms. Sarah Kimani" || l.price != 40000 || l.was != 60000 || l.capacity != 100 || l.booked != 82 {
		t.Errorf("the live class as the design shows it: %+v", l)
	}
	if want := time.Date(2026, 12, 5, 10, 0, 0, 0, kampala); !l.start.Equal(want) || l.minutes != 120 {
		t.Errorf("moved to the next Saturday at the same time, so the countdown runs: %v (want %v)", l.start, want)
	}
	if l.intro != sampleRecordings+"live/p7-maths-revision-bootcamp-intro.mp4" || l.introSeconds != 120 {
		t.Errorf("the introduction the play button opens, two minutes as the design's player runs: %q %d", l.intro, l.introSeconds)
	}
	if l.photo != "live/live-hero-wide.png" || l.assets["live/live-hero-wide.png"] != "src/mock/images/live-hero-wide.png" {
		t.Errorf("the hero picture: %q %v", l.photo, l.assets)
	}
	var features, syllabus []map[string]any
	if err := json.Unmarshal(l.features, &features); err != nil || len(features) != 2 || features[0]["tone"] != "green" || features[1]["tone"] != "red" || features[0]["fg"] != nil {
		t.Errorf("features keep a tone, not the design's colours: %s %v", l.features, err)
	}
	if err := json.Unmarshal(l.syllabus, &syllabus); err != nil || len(syllabus) != 2 || syllabus[0]["tone"] != "orange" || syllabus[1]["tone"] != "blue" || syllabus[0]["minutes"] != float64(20) {
		t.Errorf("the syllabus with tones and minutes: %s %v", l.syllabus, err)
	}
	if len(l.more) != 2 {
		t.Fatalf("the other live classes: %+v", l.more)
	}
	if m := l.more[0]; m.title != "English P7 Revision Bootcamp" || m.subject != "English" || m.capacity != 88 || m.price != 40000 ||
		!m.start.Equal(time.Date(2026, 12, 12, 10, 0, 0, 0, kampala)) || m.photo != "live/live-more-1.png" {
		t.Errorf("moved by the same weeks as the main class, its seats as its capacity: %+v", m)
	}
	if m := l.more[1]; !m.start.Equal(time.Date(2026, 12, 19, 10, 0, 0, 0, kampala)) {
		t.Errorf("the third Saturday: %v", m.start)
	}
}

func TestToneOfTheDesignColours(t *testing.T) {
	for fg, want := range map[string]string{"#2D4A6E": "blue", "#0F7A38": "green", "#DC3545": "red", "#F97316": "orange", "#123456": "blue"} {
		if got := toneOf(fg); got != want {
			t.Errorf("toneOf(%s) = %s, want %s", fg, got, want)
		}
	}
}
