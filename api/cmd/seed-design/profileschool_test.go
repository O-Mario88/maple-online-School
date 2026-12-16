package main

import (
	"encoding/json"
	"slices"
	"testing"
	"time"
)

// The School Network profile page's sample (riversideProfile in the export), cut down.
const profileSchoolJSON = `{
  "slug": "riverside", "name": "Riverside Secondary School", "kind": "Secondary School", "place": "Kampala, Uganda",
  "banner": {"$asset": "assets/images/network-campus.jpg"}, "crest": {"$asset": "assets/images/mock/net-crest-riverside.png"},
  "about": {"body": "A leading secondary school.", "chips": [{"label": "O’Level & A’Level"}, {"label": "Boarding & Day"}, {"label": "STEM, Arts & Sports"}],
    "photo": {"$asset": "assets/images/mock/net-robotics.jpg"}},
  "highlights": [{"value": "1,200", "label": "Learners"}, {"value": "98%", "label": "Pass Rate"}, {"value": "25", "label": "Teachers"}, {"value": "12", "label": "Years"}],
  "posts": [{"ago": "2h ago", "body": "Our Robotics Team Wins National STEM Challenge! 🏆 Thank you to our teachers, parents and partners.",
    "media": {"images": [{"$asset": "assets/images/mock/net-robotics.jpg"}, {"$asset": "assets/images/mock/net-trophy.jpg"}]},
    "reactions": 1200, "comments": 86, "shares": 204}],
  "admissions": {"steps": ["Apply on Maple with your latest report card", "Sit the entry assessment"]},
  "jobs": [{"title": "Mathematics Teacher (Secondary)", "meta": "Full-time · Kampala · Apply by: 30 Nov"}],
  "events": [{"month": "NOV", "day": "12", "title": "Open Day – Riverside Secondary", "detail": "Tour the campus and meet our teachers."}],
  "gallery": [{"$asset": "assets/images/mock/net-trophy.jpg"}, {"$asset": "assets/images/network-campus.jpg"}]
}`

func TestTheProfileSampleBecomesItsOwnListedSchool(t *testing.T) {
	now := time.Date(2026, 12, 16, 9, 0, 0, 0, time.UTC)
	p, err := profileSchoolFromExport(json.RawMessage(profileSchoolJSON), now)
	if err != nil {
		t.Fatal(err)
	}
	if p.slug != "riverside-secondary" || p.Name != "Riverside Secondary School" || p.town != "Kampala" || p.Kind != "Secondary School" {
		t.Errorf("its own link, name, town and type, apart from the directory's Riverside High School: %q %q %q %q", p.slug, p.Name, p.town, p.Kind)
	}
	if p.learners != 1200 || p.passRate != 98 || p.teachers != 25 || p.established != 2014 {
		t.Errorf("the highlights' figures: %d learners, %d%%, %d teachers, founded %d", p.learners, p.passRate, p.teachers, p.established)
	}
	if !slices.Equal(p.levels, []string{"O-Level", "A-Level"}) || p.stay != "Day & Boarding" || !slices.Equal(p.programs, []string{"STEM", "Arts", "Sports"}) {
		t.Errorf("the about chips as the directory's values: %v %q %v", p.levels, p.stay, p.programs)
	}
	if want := []string{"assets/images/network-campus.jpg", "assets/images/mock/net-robotics.jpg", "assets/images/mock/net-trophy.jpg"}; !slices.Equal(p.photos, want) {
		t.Errorf("the photos: the campus, the about photo, then the gallery without repeats: %v", p.photos)
	}
	if len(p.Posts) != 1 || p.Posts[0].ago != 2*time.Hour || p.Posts[0].Reactions != 1200 {
		t.Errorf("the school's post, 2 hours old: %+v", p.Posts)
	}
	if p.vacancyCloses.Format("2006-01-02") != "2027-11-30" || p.openDay.Format("2006-01-02") != "2027-11-12" {
		t.Errorf("the vacancy and the open day fall on their next dates: %v %v", p.vacancyCloses, p.openDay)
	}
}

func TestAProfileSampleWithoutItsFiguresIsRefused(t *testing.T) {
	if _, err := profileSchoolFromExport(json.RawMessage(`{"name": "X", "place": "Kampala, Uganda", "highlights": [{"value": "many", "label": "Learners"}]}`), time.Now()); err == nil {
		t.Error("a learner count that isn't a number")
	}
}
