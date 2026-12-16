package main

import (
	"encoding/json"
	"testing"
)

// A cut-down sample learner home in the export's shape (camelCase, pictures as $asset).
const sampleLearnerHomeJSON = `{
  "date": "WEDNESDAY, 2 DECEMBER", "greeting": "Good morning, Daniel",
  "hero": {"$asset": "src/mock/images/ldash-hero.png"},
  "progress": 89, "progressDelta": "+4% this week", "toDo": 2, "marked": 12, "upcoming": 15,
  "work": [{"id": "w1", "title": "S3 Maths · Algebra Worksheet", "due": "Due Fri, 4 Dec", "state": "todo", "href": "/learn/assignments"}],
  "live": {"title": "Fractions and Decimals", "day": "Wed, 2 Dec", "time": "09:00 – 10:00", "teacher": "Ms. Achieng", "href": "/learn/live"},
  "liveArt": {"$asset": "src/mock/images/ldash-live.png"},
  "subjects": [{"subject": "Mathematics", "score": 92}, {"subject": "Physics", "score": 86}, {"subject": "Biology", "score": 90}],
  "reading": {"title": "Our Changing Earth", "subject": "Geography", "topic": "Chapter 3", "percent": 65,
    "cover": {"$asset": "src/mock/images/ldash-earth.png"}, "href": "/learn/library"},
  "goal": 90, "streak": {"days": 8, "today": true},
  "notices": [
    {"id": "n1", "title": "End of Term Assessments", "detail": "Schedule now available", "ago": "2h ago", "icon": "calendar", "href": "/inbox"},
    {"id": "n2", "title": "Career Talk: STEM Opportunities", "detail": "This Friday at 4:00 PM", "ago": "1d ago", "icon": "cap", "href": "/inbox"}],
  "recorded": [
    {"id": "r1", "title": "The Pythagorean Theorem", "subject": "Mathematics", "level": "S3", "length": "18:24",
     "picture": {"$asset": "src/mock/images/ldash-rec-maths.png"}, "href": "/learn/lessons"},
    {"id": "r2", "title": "Human Cell Structure", "subject": "Biology", "level": "S3", "length": "22:10",
     "picture": {"$asset": "src/mock/images/ldash-rec-biology.png"}, "href": "/learn/lessons"}],
  "workArt": {"$asset": "src/mock/images/ldash-books.png"},
  "achievement": {"title": "Maths Mastery", "detail": "Completed 5 maths lessons"}
}`

func TestTheSampleLearnerHomeBecomesTheLearnersRecords(t *testing.T) {
	h, err := learnerHomeFromExport(json.RawMessage(sampleLearnerHomeJSON))
	if err != nil {
		t.Fatal(err)
	}
	if h.goal != 90 || h.streak != 8 || h.marked != 12 || h.level != "S3" {
		t.Errorf("the term target, streak, marked work and the classes' level: %+v", h)
	}
	if len(h.subjects) != 3 || h.subjects[1].name != "Physics" || h.subjects[1].score != 86 {
		t.Errorf("each subject with its mark: %+v", h.subjects)
	}
	if h.reading.title != "Our Changing Earth" || h.reading.subject != "Geography" || h.reading.percent != 65 || h.reading.cover != "learner-home/ldash-earth.png" {
		t.Errorf("the book in progress, its cover a site image: %+v", h.reading)
	}
	if len(h.recorded) != 2 || h.recorded[0].title != "The Pythagorean Theorem" || h.recorded[0].subject != "Mathematics" ||
		h.recorded[0].seconds != 18*60+24 || h.recorded[1].seconds != 22*60+10 {
		t.Errorf("the recorded lessons with their length in seconds: %+v", h.recorded)
	}
	if len(h.notices) != 2 || h.notices[0].hoursAgo != 2 || h.notices[1].hoursAgo != 24 || h.notices[1].detail != "This Friday at 4:00 PM" {
		t.Errorf("the announcements and how long ago they came: %+v", h.notices)
	}
	p := h.pictures
	if p.Hero == nil || *p.Hero != "learner-home/ldash-hero.png" || p.HeroPhone != nil || *p.Live != "learner-home/ldash-live.png" ||
		*p.Assignments != "learner-home/ldash-books.png" || p.Subjects["Biology"] != "learner-home/ldash-rec-biology.png" {
		t.Errorf("the home's pictures as site keys, the recordings' by subject: %+v", p)
	}
	if h.assets["learner-home/ldash-rec-maths.png"] != "src/mock/images/ldash-rec-maths.png" || len(h.assets) != 6 {
		t.Errorf("every picture is stored: %v", h.assets)
	}
}

func TestASampleLearnerHomeNeedsSensibleData(t *testing.T) {
	valid := func() map[string]any {
		var m map[string]any
		if err := json.Unmarshal([]byte(sampleLearnerHomeJSON), &m); err != nil {
			t.Fatal(err)
		}
		return m
	}
	for name, change := range map[string]func(map[string]any){
		"no subjects":                func(m map[string]any) { m["subjects"] = []any{} },
		"a target below 50":          func(m map[string]any) { m["goal"] = 40 },
		"a mark above 100":           func(m map[string]any) { m["subjects"].([]any)[0].(map[string]any)["score"] = 120 },
		"a length in minutes":        func(m map[string]any) { m["recorded"].([]any)[0].(map[string]any)["length"] = "18 min" },
		"an unknown time ago":        func(m map[string]any) { m["notices"].([]any)[0].(map[string]any)["ago"] = "soon" },
		"recordings of mixed levels": func(m map[string]any) { m["recorded"].([]any)[1].(map[string]any)["level"] = "S4" },
	} {
		m := valid()
		change(m)
		raw, _ := json.Marshal(m)
		if _, err := learnerHomeFromExport(raw); err == nil {
			t.Errorf("%s: want an error", name)
		}
	}
}

func TestTheMarkedWorkMakesTheSamplesStreak(t *testing.T) {
	days := markedDays(8, 12)
	want := []int{0, 1, 2, 3, 4, 5, 6, 7, 10, 12, 14, 16}
	if len(days) != len(want) {
		t.Fatalf("one day per piece of work: %v", days)
	}
	for i := range want {
		if days[i] != want[i] {
			t.Fatalf("a day each for the streak, then every other day after a two-day gap: %v", days)
		}
	}
	if d := markedDays(8, 3); len(d) != 3 || d[2] != 2 {
		t.Errorf("fewer pieces than streak days: %v", d)
	}
}

func TestTheSampleLearnersWorkIsSetForTheSubjectClassItNames(t *testing.T) {
	raw := json.RawMessage(`{"date": "WEDNESDAY, 2 DECEMBER", "goal": 90, "marked": 1, "streak": {"days": 1},
	  "recorded": [{"title": "Cells", "subject": "Biology", "level": "S3", "length": "10:00"}],
	  "subjects": [{"subject": "Mathematics", "score": 92}, {"subject": "Biology", "score": 90}, {"subject": "Chemistry", "score": 88}],
	  "work": [
	    {"id": "w1", "title": "S3 Maths · Quadratic Equations", "due": "Due Fri, 4 Dec", "state": "todo"},
	    {"id": "w2", "title": "S3 Biology · Respiration Practical Report", "due": "Due Sat, 5 Dec", "state": "todo"},
	    {"id": "w3", "title": "S3 Chemistry · Acids, Bases & Salts", "due": null, "state": "submitted"}]}`)
	h, err := learnerHomeFromExport(raw)
	if err != nil {
		t.Fatal(err)
	}
	want := []homeWorkSeed{
		{title: "S3 Maths · Quadratic Equations", subject: "Mathematics", dueInDays: 2},
		{title: "S3 Biology · Respiration Practical Report", subject: "Biology", dueInDays: 3},
		{title: "S3 Chemistry · Acids, Bases & Salts", subject: "Chemistry", handedIn: true},
	}
	if len(h.work) != len(want) {
		t.Fatalf("each piece of work: %+v", h.work)
	}
	for i, w := range want {
		if h.work[i] != w {
			t.Errorf("work %d: got %+v, want %+v", i, h.work[i], w)
		}
	}
	bad := json.RawMessage(`{"goal": 90, "subjects": [{"subject": "Biology", "score": 90}],
	  "recorded": [{"title": "Cells", "subject": "Biology", "level": "S3", "length": "10:00"}],
	  "work": [{"title": "S3 History · Kingdoms", "state": "todo"}]}`)
	if _, err := learnerHomeFromExport(bad); err == nil {
		t.Error("work in a subject the learner doesn't take is refused")
	}
}

// The approved learner home's sample names its work without a subject, so the seeder says which of
// Daniel's subject classes each piece is set for.
func TestTheApprovedSamplesWorkIsSetForItsSubjectClass(t *testing.T) {
	raw := json.RawMessage(`{"date": "WEDNESDAY, 2 DECEMBER", "goal": 90, "marked": 1, "streak": {"days": 1},
	  "recorded": [{"title": "Cells", "subject": "Biology", "level": "S3", "length": "10:00"}],
	  "subjects": [{"subject": "Mathematics", "score": 92}, {"subject": "Physics", "score": 86}],
	  "work": [
	    {"id": "w1", "title": "Algebra Worksheet", "due": "Due Fri, 4 Dec", "state": "todo"},
	    {"id": "w2", "title": "Science Lab Report", "due": "Due Sat, 5 Dec", "state": "todo"},
	    {"id": "w3", "title": "Quadratic Equations – Problem Set 2", "due": null, "state": "submitted"}]}`)
	h, err := learnerHomeFromExport(raw)
	if err != nil {
		t.Fatal(err)
	}
	want := []homeWorkSeed{
		{title: "Algebra Worksheet", subject: "Mathematics", dueInDays: 2},
		{title: "Science Lab Report", subject: "Physics", dueInDays: 3},
		{title: "Quadratic Equations – Problem Set 2", subject: "Mathematics", handedIn: true},
	}
	if len(h.work) != len(want) {
		t.Fatalf("each piece of work: %+v", h.work)
	}
	for i, w := range want {
		if h.work[i] != w {
			t.Errorf("work %d: got %+v, want %+v", i, h.work[i], w)
		}
	}
}
