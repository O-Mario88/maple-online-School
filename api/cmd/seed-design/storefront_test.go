package main

import (
	"encoding/json"
	"testing"
)

const sampleStorefront = `{
  "handle": "sarah-kimani", "name": "Ms. Sarah Kimani", "title": "Mathematics Teacher and Curriculum Creator",
  "bannerPhoto": {"$asset": "src/mock/images/teacher-banner.jpg"}, "avatar": {"$asset": "src/mock/images/teacher-avatar.jpg"},
  "online": true, "introLength": "1:48",
  "quotes": ["Helping students build confidence in Mathematics."], "tags": ["Mathematics", "STEM"],
  "badges": [{"label": "MSc Education", "icon": "school"}],
  "stats": [{"value": "25K+", "label": "Students taught", "icon": "people"}, {"value": "96%", "label": "Exam pass rate", "icon": "chart"},
    {"value": "4.9", "label": "2,340 reviews", "icon": "star"}, {"value": "15+", "label": "Countries", "icon": "globe"}],
  "tabs": ["Overview", "Subjects (8)", "Live Classes", "Maple Shorts (42)", "Reviews (2.3K)", "Achievements", "About"],
  "about": ["Hi! I'm Sarah."], "highlights": ["Clear explanations"],
  "credentials": [{"title": "MSc in Mathematics Education", "detail": "University of Nairobi", "icon": "school"}],
  "booking": {"modes": [
    {"key": "one", "label": "1:1 Tutoring", "title": "1:1 Online Tutoring", "priceUGX": 25000, "minutes": 50},
    {"key": "group", "label": "Group Class", "title": "Small Group Class (up to 6)", "priceUGX": 12000, "minutes": 60}],
    "days": [{"key": "mon", "day": "Mon", "date": "Nov 3", "slots": ["9:00 AM", "10:00 AM", "11:00 AM"]},
      {"key": "thu", "day": "Thu", "date": "Nov 6", "slots": []}]},
  "courses": [
    {"title": "Complete Mathematics for Primary 7 (2024 Curriculum)", "photo": {"$asset": "src/mock/images/teacher-course-1.jpg"},
     "meta": "UNEB · Primary 7", "rating": 4.9, "reviews": "4.9K", "priceUGX": 120000, "wasUGX": 160000, "tint": "#223A58"},
    {"title": "Problem Solving Masterclass", "photo": {"$asset": "src/mock/images/teacher-course-3.jpg"},
     "meta": "All levels", "rating": 4.9, "reviews": "540", "priceUGX": 70000, "wasUGX": 0, "tint": "#0F7A38"}],
  "reviews": [{"name": "Amina N.", "where": "Uganda · Primary 7", "text": "Her explanations are so clear."}],
  "rating": 4.9, "reviewCount": 2340
}`

func TestTheSampleStorefrontBecomesATeachersStorefront(t *testing.T) {
	s, err := storefrontFromExport(json.RawMessage(sampleStorefront))
	if err != nil {
		t.Fatal(err)
	}
	if s.handle != "sarah-kimani" || s.name != "Ms. Sarah Kimani" || s.title != "Mathematics Teacher and Curriculum Creator" ||
		s.banner != "storefront/teacher-banner.jpg" || s.avatar != "storefront/teacher-avatar.jpg" {
		t.Errorf("who the teacher is: %+v", s)
	}
	if s.assets["storefront/teacher-banner.jpg"] != "src/mock/images/teacher-banner.jpg" || len(s.assets) != 4 {
		t.Errorf("the banner, avatar and two course pictures are stored: %v", s.assets)
	}
	if len(s.quotes) != 1 || len(s.tags) != 2 || len(s.about) != 1 || len(s.highlights) != 1 {
		t.Errorf("the teacher's words as written: %+v", s)
	}
	if string(s.badges) != `[{"icon":"school","label":"MSc Education"}]` ||
		string(s.credentials) != `[{"detail":"University of Nairobi","icon":"school","title":"MSc in Mathematics Education"}]` {
		t.Errorf("badges and credentials: %s %s", s.badges, s.credentials)
	}
	// The 1:1 and the group class (its seats from its title), and the tutoring hours the design's times come from:
	// each day from its first time to an hour after its last, and no hours on a day without times.
	if s.tutoring == nil || s.tutoring.price != 25000 || s.tutoring.minutes != 50 || s.tutoring.subject != "Mathematics" ||
		s.tutoring.groupPrice != 12000 || s.tutoring.groupMinutes != 60 || s.tutoring.groupSeats != 6 {
		t.Errorf("the tutoring offer: %+v", s.tutoring)
	}
	if string(s.tutoring.hours) != `[{"day":"Mon","start":"9:00 AM","end":"12:00 PM","available":true},`+
		`{"day":"Tue","start":null,"end":null,"available":false},{"day":"Wed","start":null,"end":null,"available":false},`+
		`{"day":"Thu","start":null,"end":null,"available":false},{"day":"Fri","start":null,"end":null,"available":false},`+
		`{"day":"Sat","start":null,"end":null,"available":false},{"day":"Sun","start":null,"end":null,"available":false}]` {
		t.Errorf("the tutoring hours: %s", s.tutoring.hours)
	}
	if len(s.courses) != 2 {
		t.Fatalf("every course: %+v", s.courses)
	}
	a, b := s.courses[0], s.courses[1]
	if a.slug != "complete-mathematics-for-primary-7-2024-curriculum" || a.kind != "course" || a.board != "UNEB" || a.level != "Primary" ||
		a.subject != "Mathematics" || a.teacher != "Ms. Sarah Kimani" || a.photo != "storefront/teacher-course-1.jpg" ||
		a.price != 120000 || a.was == nil || *a.was != 160000 || a.meta != "UNEB · Primary 7" || a.tint != "#223A58" {
		t.Errorf("a course as the design shows it: %+v", a)
	}
	if b.board != "Any" || b.level != "" || b.was != nil {
		t.Errorf("a course for every curriculum, without an old price: %+v", b)
	}
	// Reviews are real tutoring reviews from the learners the design names; the design's totals are brought forward.
	if len(s.reviews) != 1 || s.reviews[0].learner != "Amina N." || s.reviews[0].text != "Her explanations are so clear." {
		t.Errorf("reviews: %+v", s.reviews)
	}
}

// The design's figures are its totals: the seed brings forward what the records don't count.
func TestTheSampleStorefrontsFiguresAreItsTotals(t *testing.T) {
	s, err := storefrontFromExport(json.RawMessage(sampleStorefront))
	if err != nil {
		t.Fatal(err)
	}
	want := storefrontTotals{"students": 25000, "exam_sitters": 100, "exam_passes": 96, "reviews": 2340, "review_stars": 11466,
		"countries": 15, "courses": 8, "shorts": 42}
	if len(s.totals) != len(want) {
		t.Fatalf("the totals: %v", s.totals)
	}
	for m, n := range want {
		if s.totals[m] != n {
			t.Errorf("%s: got %d, want %d", m, s.totals[m], n)
		}
	}
}

func TestAStorefrontNeedsAHandle(t *testing.T) {
	if _, err := storefrontFromExport(json.RawMessage(`{"name": "Nobody"}`)); err == nil {
		t.Error("a storefront without a handle is refused")
	}
}
