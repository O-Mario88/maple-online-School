package main

import (
	"math"
	"testing"
	"time"
)

func TestReviewsAverageToTheSampleRating(t *testing.T) {
	for _, c := range []struct {
		rating  float64
		reviews int
	}{{4.9, 320}, {4.8, 274}, {4.9, 198}, {4.7, 156}, {5, 3}, {3.5, 10}} {
		fives := fivesFor(c.rating, c.reviews)
		avg := 4 + float64(fives)/float64(c.reviews)
		if c.rating < 4 {
			avg = float64(4*fives+3*(c.reviews-fives)) / float64(c.reviews)
		}
		if math.Round(avg*10)/10 != c.rating {
			t.Errorf("%v from %d reviews: %d fives average %v", c.rating, c.reviews, fives, avg)
		}
	}
}

func TestTheSampleWeekMovesToThisWeek(t *testing.T) {
	now := time.Date(2026, 11, 7, 21, 0, 0, 0, seedZone)
	shift := daysSince("2026-10-21", now)
	if shift != 17 {
		t.Fatalf("shift = %d", shift)
	}
	got := hubAt("2026-10-19", "16:00", shift)
	if want := time.Date(2026, 11, 5, 16, 0, 0, 0, seedZone); !got.Equal(want) {
		t.Errorf("Monday 16:00 lands on %v, want %v", got, want)
	}
}

func TestABootcampsPlanHoldsTheSampleSessions(t *testing.T) {
	sampleNow := time.Date(2026, 10, 21, 9, 20, 0, 0, seedZone)
	known := []planned{
		{title: "Session 8", start: time.Date(2026, 10, 19, 16, 0, 0, 0, seedZone), minutes: 60},
		{title: "Session 9", start: time.Date(2026, 10, 24, 10, 0, 0, 0, seedZone), minutes: 120},
		{title: "Revision Clinic", start: time.Date(2026, 10, 25, 15, 0, 0, 0, seedZone), minutes: 60},
	}
	plan := campPlan(known, 12, 8, sampleNow)
	if len(plan) != 12 {
		t.Fatalf("%d sessions", len(plan))
	}
	done := 0
	for i, p := range plan {
		if !p.start.Add(time.Duration(p.minutes) * time.Minute).After(sampleNow) {
			done++
		}
		if i > 0 && !p.start.After(plan[i-1].start) {
			t.Errorf("session %d isn't after the one before", i+1)
		}
	}
	if done != 8 {
		t.Errorf("%d held by now, want 8", done)
	}
	if plan[0].title != "Session 1" || plan[7].title != "Session 8" || plan[9].title != "Revision Clinic" || plan[11].title != "Session 12" {
		t.Errorf("titles: %q %q %q %q", plan[0].title, plan[7].title, plan[9].title, plan[11].title)
	}
	if !plan[6].start.Equal(known[0].start.AddDate(0, 0, -7)) {
		t.Errorf("earlier sessions are weekly: %v", plan[6].start)
	}
}

func TestAnUpcomingBootcampStartsOnItsDay(t *testing.T) {
	day, total, err := upcomingCamp("Starts 2 Nov 2026", "12 sessions • With certificates")
	if err != nil || day != "2026-11-02" || total != 12 {
		t.Errorf("got %s, %d, %v", day, total, err)
	}
	if _, _, err := upcomingCamp("Soon", ""); err == nil {
		t.Error("an unreadable start is an error")
	}
}

func TestAHubSessionsTitleNamesItsLevelSubjectAndTopic(t *testing.T) {
	cases := []struct{ title, level, subject, topic string }{
		{"S3 Mathematics · Quadratic Equations", "S3", "Mathematics", "Quadratic Equations"},
		{"S3 Physics · Linear & Non-Linear Motion", "S3", "Physics", "Linear & Non-Linear Motion"},
		{"Mathematics - Fractions and Decimals", "", "Mathematics", "Fractions and Decimals"},
		{"UNEB UCE Mathematics Construct Clinic", "", "", "UNEB UCE Mathematics Construct Clinic"},
		{"S3–S4 Mathematics · UCE Construct Prep", "", "", "S3–S4 Mathematics · UCE Construct Prep"},
	}
	for _, c := range cases {
		level, subject, topic := subjectOf(c.title)
		if level != c.level || subject != c.subject || topic != c.topic {
			t.Errorf("%q: got %q, %q, %q", c.title, level, subject, topic)
		}
	}
}

func TestASampleBootcampSessionJoinsTheListedBootcampItNames(t *testing.T) {
	listed := []string{"UNEB UCE Mathematics Construct Prep", "NCDC S3–S4 Science Practical Skills"}
	cases := map[string]string{
		"S3–S4 Mathematics · UCE Construct Prep":  "UNEB UCE Mathematics Construct Prep",
		"UNEB UCE Mathematics Construct Clinic":   "UNEB UCE Mathematics Construct Clinic",
		"S3 Chemistry · Acids, Bases & Salts Lab": "S3 Chemistry · Acids, Bases & Salts Lab",
	}
	for session, want := range cases {
		if got := campOf(listed, session); got != want {
			t.Errorf("%q: got %q, want %q", session, got, want)
		}
	}
}

func TestAnOpenClassIsAtTheLevelItsSubjectNames(t *testing.T) {
	for subject, want := range map[string]string{"S3 Mathematics": "S3", "P7 English": "P7", "General": "", "O-Level Science": ""} {
		if got := subjectLevel(subject); got != want {
			t.Errorf("%q: got %q, want %q", subject, got, want)
		}
	}
	if got := hubSiteKey("assets/images/mock/livehub-class-1.png"); got != "livehub/livehub-class-1.png" {
		t.Errorf("the class picture's site key: %q", got)
	}
}

func TestABootcampIsForTheSubjectItsTitleNames(t *testing.T) {
	for title, want := range map[string]string{
		"S3 Chemistry · Acids, Bases & Salts Lab": "Chemistry",
		"UNEB UCE Mathematics Construct Clinic":   "Mathematics",
		"CBC S3–S4 Science Practical Skills":      "Science",
		"Study Skills Week":                       "General",
	} {
		if got := campSubject(title); got != want {
			t.Errorf("campSubject(%q) = %q, want %q", title, got, want)
		}
	}
}
