package main

import (
	"encoding/json"
	"testing"
	"time"
)

const sampleTeacherPage = `{
  "handle": "sarahn", "today": "2026-12-18",
  "bannerPhoto": {"$asset": "assets/images/mock/teacher-page-hero.jpg"},
  "avatar": {"$asset": "assets/images/mock/teacher-page-avatar.jpg"},
  "tags": ["Algebra", "Geometry", "Fractions"],
  "courses": [
    {"title": "Algebra essentials", "photo": {"$asset": "assets/images/mock/teacher-page-algebra.jpg"}, "lessons": 12, "priceUGX": 0},
    {"title": "Fractions made simple", "photo": {"$asset": "assets/images/mock/teacher-page-fractions.jpg"}, "lessons": 8, "priceUGX": 0}
  ],
  "upcoming": [
    {"key": "g1", "kind": "group", "title": "Fractions clinic", "startsAt": "2026-12-19T16:00:00+03:00", "minutes": 60, "priceUGX": 15000},
    {"key": "l1", "kind": "live", "title": "Solving linear equations", "startsAt": "2026-12-21T10:00:00+03:00", "minutes": 45, "priceUGX": 0}
  ],
  "groupTimes": ["2026-12-19T16:00:00+03:00", "2026-12-19T17:00:00+03:00"]
}`

func TestTheTeacherPageMockupBecomesTheDesignTeachersRecords(t *testing.T) {
	// Seeded three days after the mockup's day, every session moves three days on.
	p, err := teacherPageFromExport(json.RawMessage(sampleTeacherPage), time.Date(2026, 12, 21, 8, 0, 0, 0, eat))
	if err != nil {
		t.Fatal(err)
	}
	if p.handle != "sarahn" || len(p.tags) != 3 || p.banner != "teacher-page/teacher-page-hero.jpg" || p.avatar != "teacher-page/teacher-page-avatar.jpg" ||
		p.assets[p.banner] != "assets/images/mock/teacher-page-hero.jpg" {
		t.Errorf("who the teacher is: %+v", p)
	}
	if len(p.courses) != 2 || p.courses[0].slug != "sarahn-algebra-essentials" || p.courses[0].lessons != 12 ||
		p.courses[0].photo != "teacher-page/teacher-page-algebra.jpg" || p.courses[0].popularity <= p.courses[1].popularity {
		t.Errorf("the courses, in the mockup's order: %+v", p.courses)
	}
	if len(p.live) != 1 || p.live[0].title != "Solving linear equations" || p.live[0].minutes != 45 ||
		!p.live[0].at.Equal(time.Date(2026, 12, 24, 10, 0, 0, 0, eat)) {
		t.Errorf("the live class, moved on: %+v", p.live)
	}
	if len(p.group) != 2 || p.group[0].title != "Fractions clinic" || p.group[0].price != 15000 ||
		!p.group[1].at.Equal(time.Date(2026, 12, 22, 17, 0, 0, 0, eat)) {
		t.Errorf("the group sessions at the mockup's two times: %+v", p.group)
	}
	if _, err := teacherPageFromExport(json.RawMessage(`{"handle": "sarahn", "today": "18 Dec"}`), time.Now()); err == nil {
		t.Error("a day that isn't a date is refused")
	}
}
