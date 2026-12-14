package main

import (
	"encoding/json"
	"testing"
	"time"
)

func TestRegisterFromExport(t *testing.T) {
	raw := json.RawMessage(`{
		"course": "O-Level Mathematics",
		"topic": "Quadratic Equations –\nSolving by Factorization",
		"courseThumb": {"$asset": "assets/images/mock/builder-thumb.jpg"},
		"videoThumb": {"$asset": "assets/images/mock/teacher-home-live.jpg"},
		"dateLabel": "Thu, 29 Oct 2026",
		"timeLabel": "10:00 AM – 11:00 AM",
		"kpis": [
			{"id": "total", "value": "8"}, {"id": "present", "value": "5"}, {"id": "engaged", "value": "3"},
			{"id": "partial", "value": "1"}, {"id": "absent", "value": "1"}, {"id": "late", "value": "1"}, {"id": "excused", "value": "1"}
		],
		"students": [
			{"name": "Amina K.", "cohort": "Term 3 Cohort A", "photo": {"$asset": "assets/a.jpg"}, "status": "Present Engaged",
			 "engagementPct": 92, "joinTime": "09:59", "leaveTime": "11:00"},
			{"name": "James T.", "cohort": "Term 3 Cohort A", "photo": {"$asset": "assets/j.jpg"}, "status": "Partial",
			 "engagementPct": 34, "joinTime": "10:22", "leaveTime": "11:00", "reasonCode": "Technical Issue", "overrideNotes": "Lost internet"},
			{"name": "Esther W.", "cohort": "Term 3 Cohort A", "photo": {"$asset": "assets/e.jpg"}, "status": "Excused",
			 "engagementPct": null, "joinTime": "—", "leaveTime": "—"}
		],
		"chapters": [
			{"timestamp": "00:00", "title": "Introduction & Learning\nObjectives", "duration": "2:15"},
			{"timestamp": "50:10", "title": "Practice Questions & Q&A", "duration": "9:50"}
		]
	}`)
	got, err := registerFromExport(raw)
	if err != nil {
		t.Fatalf("registerFromExport: %v", err)
	}
	start := time.Date(2026, 10, 29, 7, 0, 0, 0, time.UTC)
	if got.course != "O-Level Mathematics" || got.topic != "Quadratic Equations – Solving by Factorization" || got.cohort != "Term 3 Cohort A" ||
		!got.start.Equal(start) || got.minutes != 60 {
		t.Fatalf("the class: %+v", got)
	}
	if got.coverKey != "register/builder-thumb.jpg" || got.posterKey != "register/teacher-home-live.jpg" || got.assets[got.coverKey] != "assets/images/mock/builder-thumb.jpg" {
		t.Errorf("pictures: %s %s %v", got.coverKey, got.posterKey, got.assets)
	}
	if got.recordingSeconds != 3600 || len(got.chapters) != 2 || got.chapters[1].startsAt != 3010 || got.chapters[0].title != "Introduction & Learning Objectives" {
		t.Errorf("recording: %d %+v", got.recordingSeconds, got.chapters)
	}
	amina := got.learners[0]
	if amina.status != "present_engaged" || !amina.joined.Equal(start.Add(-time.Minute)) || !amina.left.Equal(start.Add(time.Hour)) || *amina.engagement != 92 || amina.photo != "assets/a.jpg" || amina.setByTeacher {
		t.Errorf("Amina: %+v", amina)
	}
	if james := got.learners[1]; !james.setByTeacher || james.reason != "Technical Issue" || james.notes != "Lost internet" || james.status != "partial" {
		t.Errorf("a status the teacher gave a reason for is theirs: %+v", james)
	}
	if esther := got.learners[2]; !esther.setByTeacher || esther.status != "excused" || esther.joined != nil || esther.engagement != nil {
		t.Errorf("an excused learner: %+v", esther)
	}
	// The sample counts 8 learners and lists 3: the other 5 make up its tiles (2 engaged, 1 passive, 1 absent, 1 late).
	if len(got.learners) != 8 {
		t.Fatalf("learners: %d", len(got.learners))
	}
	tally := map[string]int{}
	for _, l := range got.learners {
		tally[l.status]++
	}
	want := map[string]int{"present_engaged": 3, "present_passive": 1, "partial": 1, "absent": 1, "late": 1, "excused": 1}
	for status, n := range want {
		if tally[status] != n {
			t.Errorf("%s: %d, want %d (%v)", status, tally[status], n, tally)
		}
	}
}
