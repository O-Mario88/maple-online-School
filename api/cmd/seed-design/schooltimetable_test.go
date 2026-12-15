package main

import (
	"encoding/json"
	"testing"
)

// sampleSchoolTimetable is School admin › Timetable's sample as the design export writes it, cut down.
const sampleSchoolTimetable = `{"timetable": {
  "slots": [
    {"time": "8:00 – 8:40", "lessons": [
      {"subject": "English", "room": "Room 1", "teacher": "Mrs. A. Namaganda"},
      {"subject": "Mathematics", "room": "Room 1", "teacher": "Mr. J. Ochieng"}]},
    {"time": "8:40 – 9:20", "lessons": [
      {"subject": "Mathematics", "room": "Room 1", "teacher": "Mr. J. Ochieng"},
      {"subject": "Art", "room": "Room 2", "teacher": "Mrs. P. Nambi", "label": "Art & Craft"}]},
    {"time": "10:00 – 10:20", "label": "Break"},
    {"time": "10:20 – 11:00", "lessons": [
      {"subject": "Science", "room": "Lab 1", "teacher": "Mr. P. Otim"},
      {"subject": "Guidance", "room": "Room 1", "teacher": "Mrs. L. Atim"}]},
    {"time": "12:20 – 1:00", "label": "Lunch"}],
  "classes": ["Primary 4A", "Primary 4B"],
  "unscheduled": [
    {"subject": "Art", "label": "Art", "cls": "Primary 4A", "periods": "2 periods/week"},
    {"subject": "Guidance", "label": "Guidance", "cls": "Primary 4A", "periods": "1 period/week"}],
  "conflicts": [{"title": "Mr. P. Otim is double-booked", "body": "Wed 10:20 – Science for P4A and P5B, both in Lab 1"}],
  "substitutes": [
    {"name": "Mr. D. Kato", "subjects": "ICT, Mathematics", "free": "Free Mon 8:00 – 9:20"},
    {"name": "Mrs. L. Atim", "subjects": "English, Social Studies", "free": "Free Mon 8:00 – 8:40"}],
  "faces": {"Mrs. A. Namaganda": {"$asset": "assets/images/mock/pp-nakato.png"}, "Mr. P. Otim": {"$asset": "assets/images/mock/pp-kato.png"}}
}}`

func TestTheSampleTimetableIsReadAsRecords(t *testing.T) {
	tt, err := schoolTimetableFromExport(json.RawMessage(sampleSchoolTimetable))
	if err != nil {
		t.Fatal(err)
	}
	wantDay := []timetablePeriod{{"08:00", "08:40", ""}, {"08:40", "09:20", ""}, {"10:00", "10:20", "Break"}, {"10:20", "11:00", ""}, {"12:20", "13:00", "Lunch"}}
	if len(tt.periods) != len(wantDay) {
		t.Fatalf("periods: %v", tt.periods)
	}
	for i, p := range wantDay {
		if tt.periods[i] != p {
			t.Errorf("period %d: want %v, got %v", i, p, tt.periods[i])
		}
	}

	// Each unscheduled period is what the week still needs on top of the lessons the class has: Art is taught once
	// (as Art & Craft), so the week needs three; Guidance once, so two.
	want := map[string]int{"Art": 3, "Guidance": 2}
	if len(tt.needs) != len(want) {
		t.Fatalf("needs: %v", tt.needs)
	}
	for _, n := range tt.needs {
		if n.class != "Primary 4A" || want[n.subject] != n.periods {
			t.Errorf("need %+v, want %d periods", n, want[n.subject])
		}
	}
	if tt.needs[0].teacher != "Mrs. P. Nambi" || tt.needs[1].teacher != "Mrs. L. Atim" {
		t.Errorf("each need's teacher is the one teaching it already: %+v", tt.needs)
	}

	c := tt.conflict
	if c.teacher != "Mr. P. Otim" || c.day != 2 || c.start != "10:20" || c.subject != "Science" || c.class != "Primary 5B" || c.room != "Lab 1" {
		t.Fatalf("the conflict: %+v", c)
	}

	if len(tt.substitutes) != 2 {
		t.Fatalf("substitutes: %+v", tt.substitutes)
	}
	kato := tt.substitutes[0]
	if kato.name != "Mr. D. Kato" || kato.day != 0 || kato.until != "09:20" || len(kato.subjects) != 2 || kato.subjects[1] != "Mathematics" {
		t.Fatalf("Mr. D. Kato: %+v", kato)
	}
	if tt.faces["Mr. P. Otim"] != "assets/images/mock/pp-kato.png" {
		t.Fatalf("faces: %v", tt.faces)
	}
}

func TestALessonKeepsTheDesignsNameForItsSubject(t *testing.T) {
	for _, c := range []struct {
		lesson  designLesson
		subject int64
		want    string
	}{
		{designLesson{Subject: "Art", Label: "Art & Craft"}, 7, "Art & Craft"},
		{designLesson{Subject: "ICT"}, 9, "ICT"},
		{designLesson{Subject: "Guidance"}, 0, "Guidance"},
		{designLesson{Subject: "Mathematics"}, 3, ""},
	} {
		if got := lessonLabel(c.lesson, c.subject); got != c.want {
			t.Errorf("%+v: want %q, got %q", c.lesson, c.want, got)
		}
	}
}
