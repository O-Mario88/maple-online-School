package main

import (
	"encoding/json"
	"testing"
	"time"
)

const sampleExploreJSON = `{
  "NOW": "2026-10-31T10:30",
  "catalogue": [
    {"id": "x1", "title": "S3 Mathematics: Quadratic Equations & Functions", "kind": "Subjects", "curriculum": "Lower Secondary (S1–S4)",
     "subject": "Mathematics", "level": "S3", "teacher": "Mr. James Kato", "rating": 4.8, "learners": 12400, "progress": 0.42, "lessons": 36,
     "photo": {"$asset": "assets/images/mock/explore-1.jpg"}, "face": {"$asset": "assets/images/mock/explore-teacher-1.png"},
     "assignedBy": "Mr. Daniel Ssempala", "added": "2026-09-02", "popularity": 12400},
    {"id": "x7", "title": "S3 Mathematics Foundation & Applied Exercises", "kind": "Practice", "curriculum": "Lower Secondary (S1–S4)",
     "subject": "Mathematics", "level": "S3", "teacher": "Maple Practice", "rating": 4.6, "learners": 11300, "progress": 0, "lessons": 400,
     "photo": {"$asset": "assets/images/mock/explore-7.jpg"}, "face": {"$asset": "assets/images/mock/explore-teacher-7.png"}, "popularity": 11300},
    {"id": "x24", "title": "UNEB PLE Mathematics Past Papers (2018–2025)", "kind": "Past Papers", "curriculum": "Primary (P4–P7 · Maple CBC)",
     "subject": "Mathematics", "level": "P7", "teacher": "Maple Editorial Team", "rating": 4.9, "learners": 11200, "progress": 0, "lessons": 16,
     "photo": {"$asset": "assets/images/mock/explore-3.jpg"}, "face": {"$asset": "assets/images/mock/explore-teacher-3.png"}, "added": "2026-10-29", "popularity": 11200}
  ],
  "goals": [{"id": "g1", "label": "Complete 1 S3 CBC lesson", "done": true}, {"id": "g2", "label": "Join a 40-min live period", "done": false}],
  "sessions": [{"id": "l1", "title": "S3 Mathematics · Quadratic Equations (Period 2)", "subject": "Mathematics", "teacher": "Mr. James Kato",
    "start": "2026-10-31T10:00", "minutes": 40, "photo": {"$asset": "assets/images/mock/home-live-1.jpg"}, "attendees": 248}]
}`

func TestTheSampleExploreBecomesTheLearnersCatalogueGoalsAndClasses(t *testing.T) {
	e, err := learnerExploreFromExport(json.RawMessage(sampleExploreJSON))
	if err != nil {
		t.Fatal(err)
	}
	if len(e.items) != 3 {
		t.Fatalf("every sample course: %+v", e.items)
	}
	a := e.items[0]
	if a.slug != "s3-mathematics-quadratic-equations-functions" || a.kind != "course" || a.stage != "Lower Secondary" || a.class != "S3" ||
		a.size != 36 || a.popularity != 12400 || a.added != "2026-09-02" || a.progress != 0.42 || a.assignedBy != "Mr. Daniel Ssempala" ||
		a.photo != "explore/explore-1.jpg" || a.face != "explore/explore-teacher-1.png" || a.teacher != "Mr. James Kato" {
		t.Errorf("a course as the design shows it: %+v", a)
	}
	// Ten reviews make the design's rating: 4.8 is eight fives and two fours.
	if len(a.ratings) != 10 || sum(a.ratings) != 48 {
		t.Errorf("reviews averaging 4.8: %v", a.ratings)
	}
	// Those with progress are counted by the API, so they come off the learners from before.
	if a.learnersBefore != 12399 || e.items[1].learnersBefore != 11300 {
		t.Errorf("learners from before Maple's records: %d %d", a.learnersBefore, e.items[1].learnersBefore)
	}
	if e.items[1].kind != "practice" || e.items[2].kind != "paper" || e.items[2].stage != "Primary" || e.items[2].added != "" && e.items[2].added != "2026-10-29" {
		t.Errorf("kinds and stages: %+v %+v", e.items[1], e.items[2])
	}
	if e.day != "2026-10-31" || len(e.goals) != 2 || !e.goals[0].done || e.goals[1].label != "Join a 40-min live period" {
		t.Errorf("the day's goals: %s %+v", e.day, e.goals)
	}
	want := time.Date(2026, 10, 31, 10, 0, 0, 0, kampala)
	if len(e.classes) != 1 || !e.classes[0].starts.Equal(want) || e.classes[0].minutes != 40 || e.classes[0].level != "S3" ||
		e.classes[0].host != "Mr. James Kato" || e.classes[0].photo != "explore/home-live-1.jpg" {
		t.Errorf("the live classes at Kampala's clock: %+v", e.classes)
	}
}

func TestARatingBecomesTenReviews(t *testing.T) {
	for rating, want := range map[float64]int{4.6: 46, 4.7: 47, 4.9: 49, 5: 50} {
		if r, err := reviewsFor(rating); err != nil || len(r) != 10 || sum(r) != want {
			t.Errorf("%v: %v %v", rating, r, err)
		}
	}
	if _, err := reviewsFor(3.5); err == nil {
		t.Error("a rating ten fours and fives can't make is refused")
	}
}

func sum(xs []int) int {
	n := 0
	for _, x := range xs {
		n += x
	}
	return n
}
