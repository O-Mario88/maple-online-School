package main

import (
	"encoding/json"
	"testing"
	"time"
)

// A cut-down sample video hub in the export's shape (camelCase, pictures as $asset).
const sampleVideoHubJSON = `{
  "hero": {"$asset": "src/mock/images/live-hub-hero.png"},
  "subjects": ["Mathematics", "Chemistry"],
  "levels": [{"value": "UACE", "label": "UACE (A’Level)"}],
  "downloaded": ["vl-m1"], "later": [],
  "wereLive": ["vl-c1"], "takenDown": {"title": "Photosynthesis Revision", "subject": "Biology", "seconds": 2460, "watched": 720, "added": "2026-10-20"},
  "lessons": [
    {"id": "vl-m1", "n": 1, "title": "Introduction to Quadratics", "subject": "Mathematics", "level": "UACE", "topic": "Quadratics",
     "seconds": 842, "watched": 842, "added": "2026-09-02", "mine": true, "board": "x² + 5x + 6",
     "uploader": "Mr. James Kato", "views": 18420, "rating": 4.9, "likes": 2140, "comments": 186},
    {"id": "vl-m3", "n": 3, "title": "Quadratic Functions", "subject": "Mathematics", "level": "UACE", "topic": "Quadratics",
     "seconds": 1458, "watched": 756, "added": "2026-10-30", "lastWatched": "2026-10-30", "mine": true, "board": "y = x²",
     "uploader": "Mr. James Kato", "views": 12400, "rating": 4.8, "likes": 1560, "comments": 98},
    {"id": "vl-c1", "n": 1, "title": "Chemical Bonding", "subject": "Chemistry", "level": "UACE", "topic": "Bonding",
     "seconds": 1440, "watched": 0, "added": "2026-10-12", "mine": true, "board": "NaCl",
     "uploader": "Dr. Ruth Namusoke", "views": 8760, "rating": 4.9, "likes": 1120, "comments": 91}]
}`

func TestTheSampleVideoHubBecomesRecordedLessonsOfTheLearnersSubjects(t *testing.T) {
	now := time.Date(2026, 12, 3, 9, 0, 0, 0, time.UTC)
	h, err := videoHubFromExport(json.RawMessage(sampleVideoHubJSON), now)
	if err != nil {
		t.Fatal(err)
	}
	if h.hero != "video-lessons/live-hub-hero.png" || h.assets[h.hero] != "src/mock/images/live-hub-hero.png" {
		t.Errorf("the hero becomes a site image under video-lessons/: %q %v", h.hero, h.assets)
	}
	if len(h.lessons) != 3 {
		t.Fatalf("every sample lesson: %+v", h.lessons)
	}
	first, third, bonding := h.lessons[0], h.lessons[1], h.lessons[2]
	if first.subject != "Mathematics" || first.topic != "Quadratics" || first.title != "Introduction to Quadratics" || first.seconds != 842 || !first.attended {
		t.Errorf("a lesson watched to the end is attended: %+v", first)
	}
	if third.attended || third.watched != 756 || third.lastWatched == nil || !third.lastWatched.Equal(third.at) {
		t.Errorf("a lesson part watched keeps the learner's place, watched last on its day moved with the rest: %+v", third)
	}
	if first.uploader != "Mr. James Kato" || first.board != "x² + 5x + 6" || first.views != 18420 || first.likes != 2140 || first.comments != 186 || first.rating != 4.9 {
		t.Errorf("who uploaded it, its chalkboard and its figures: %+v", first)
	}
	if len(h.downloaded) != 1 || h.downloaded[0] != 0 || len(h.later) != 0 {
		t.Errorf("the saved lists, as places in the lessons: %v %v", h.downloaded, h.later)
	}
	if len(h.wereLive) != 1 || h.wereLive[0] != 2 {
		t.Errorf("the lessons that were live classes: %v", h.wereLive)
	}
	if d := h.takenDown; d == nil || d.title != "Photosynthesis Revision" || d.seconds != 2460 || d.watched != 720 || !d.at.Equal(third.at.AddDate(0, 0, -10)) {
		t.Errorf("the class whose recording was taken down: %+v", h.takenDown)
	}
	if !third.at.Equal(now.AddDate(0, 0, -videoNewestDaysAgo)) {
		t.Errorf("the newest sample lesson ran %d days ago: %v", videoNewestDaysAgo, third.at)
	}
	if want := third.at.AddDate(0, 0, -58); !first.at.Equal(want) {
		t.Errorf("the others keep their distance from it: %v, want %v", first.at, want)
	}
	if bonding.subject != "Chemistry" || bonding.attended || bonding.seconds != 1440 {
		t.Errorf("a lesson of another subject: %+v", bonding)
	}
}

func TestASampleVideoHubWithoutLessonsIsRefused(t *testing.T) {
	if _, err := videoHubFromExport(json.RawMessage(`{"hero": null, "lessons": []}`), time.Now()); err == nil {
		t.Error("no lessons should be an error")
	}
	if _, err := videoHubFromExport(json.RawMessage(`{"lessons": [{"title": "A", "subject": "Mathematics", "seconds": 60, "added": "last week"}]}`), time.Now()); err == nil {
		t.Error("a date that isn't YYYY-MM-DD should be an error")
	}
}

// The learner home's recorded lessons are the Video Lessons sample's newest he hasn't watched, newest first.
func TestTheHomesRecordedLessonsAreTheNewestUnwatchedVideos(t *testing.T) {
	hub := func(raw string) sampleVideoHub {
		var h sampleVideoHub
		if err := json.Unmarshal([]byte(raw), &h); err != nil {
			t.Fatal(err)
		}
		return h
	}
	home := func(raw string) sampleLearnerHome {
		var h sampleLearnerHome
		if err := json.Unmarshal([]byte(raw), &h); err != nil {
			t.Fatal(err)
		}
		return h
	}
	videos := hub(`{"lessons": [
		{"title": "Old", "subject": "Mathematics", "seconds": 600, "watched": 0, "added": "2026-10-01"},
		{"title": "Seen", "subject": "Mathematics", "seconds": 600, "watched": 600, "added": "2026-11-05"},
		{"title": "Cells", "subject": "Biology", "seconds": 1330, "watched": 0, "added": "2026-11-01"},
		{"title": "Newest", "subject": "Mathematics", "seconds": 760, "watched": 0, "added": "2026-11-03"}]}`)
	ok := home(`{"recorded": [{"title": "Newest", "subject": "Mathematics", "length": "12:40"}, {"title": "Cells", "subject": "Biology", "length": "22:10"}]}`)
	if err := homeRecordedAreNewestVideos(ok, videos); err != nil {
		t.Errorf("the two newest unwatched, newest first: %v", err)
	}
	for _, bad := range []string{
		`{"recorded": [{"title": "Cells", "subject": "Biology", "length": "22:10"}, {"title": "Newest", "subject": "Mathematics", "length": "12:40"}]}`,
		`{"recorded": [{"title": "Newest", "subject": "Mathematics", "length": "12:41"}]}`,
		`{"recorded": [{"title": "Seen", "subject": "Mathematics", "length": "10:00"}]}`,
		`{"recorded": [{"title": "Missing", "subject": "Mathematics", "length": "10:00"}]}`,
		`{"recorded": [{"title": "Newest", "subject": "Biology", "length": "12:40"}]}`,
	} {
		if err := homeRecordedAreNewestVideos(home(bad), videos); err == nil {
			t.Errorf("accepted %s", bad)
		}
	}
}
