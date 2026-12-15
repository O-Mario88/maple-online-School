package main

import (
	"encoding/json"
	"testing"
)

const sampleTeacherCalendarJSON = `{
  "availableNow": true,
  "timezone": "Africa/Kampala (EAT)",
  "availability": {
    "duration": "15 minutes",
    "daily": "8:00 AM – 8:00 PM",
    "buffer": "5 minutes"
  },
  "events": [
    {"day": 0, "start": 8, "duration": 0.75, "title": "Instant Help", "subtitle": "(Available)", "category": "instant"},
    {"day": 0, "start": 9, "duration": 1, "title": "O-Level Mathematics", "subtitle": "Class (School)", "category": "school"},
    {"day": 2, "start": 13.5, "duration": 1, "title": "Private Tutoring", "subtitle": "(Adam K.)", "category": "tutoring"}
  ]
}`

func TestTeacherCalendarExportParsesSettingsAndEvents(t *testing.T) {
	c, err := teacherCalendarFromExport(json.RawMessage(sampleTeacherCalendarJSON))
	if err != nil {
		t.Fatal(err)
	}
	if !c.availableNow || c.sessionMinutes != 15 || c.bufferMinutes != 5 || c.timezone != "Africa/Kampala (EAT)" {
		t.Errorf("settings: %+v", c)
	}
	if len(c.events) != 3 {
		t.Fatalf("expected 3 events, got %d", len(c.events))
	}
	if c.events[0].durationMinutes != 45 || !c.events[0].weekly {
		t.Errorf("instant help event: %+v", c.events[0])
	}
	if c.events[2].day != 2 || c.events[2].hour != 13 || c.events[2].minute != 30 || c.events[2].weekly {
		t.Errorf("tutoring event: %+v", c.events[2])
	}
}

func TestTeacherCalendarExportRejectsEmptyEvents(t *testing.T) {
	if _, err := teacherCalendarFromExport(json.RawMessage(`{"events":[]}`)); err == nil {
		t.Error("expected error for empty events")
	}
}

// The sample's duration is how tall it draws an event; its time label says when the event ends.
func TestTeacherCalendarEventsLastAsLongAsTheirTimeLabelSays(t *testing.T) {
	c, err := teacherCalendarFromExport(json.RawMessage(`{"events": [
	  {"day": 0, "start": 8, "duration": 0.85, "timeLabel": "8:00–8:45", "title": "Instant Help", "category": "instant"},
	  {"day": 2, "start": 8, "duration": 1.1, "timeLabel": "8:00–9:05", "title": "O-Level Mathematics", "category": "school"},
	  {"day": 3, "start": 11, "duration": 1, "timeLabel": "11:00–12:00", "title": "Teacher Meeting", "category": "external"},
	  {"day": 3, "start": 13, "duration": 1, "timeLabel": "1:00–2:00", "title": "Private Tutoring", "category": "tutoring"},
	  {"day": 4, "start": 16, "duration": 1.5, "title": "No label", "category": "tasks"}
	]}`))
	if err != nil {
		t.Fatal(err)
	}
	for i, want := range []int{45, 65, 60, 60, 90} {
		if got := c.events[i].durationMinutes; got != want {
			t.Errorf("%s: %d minutes, want %d", c.events[i].title, got, want)
		}
	}
}

func TestTeacherCalendarEventsKeepTheSamplesIcons(t *testing.T) {
	c, err := teacherCalendarFromExport(json.RawMessage(`{"events": [
	  {"day": 0, "start": 19, "duration": 1, "title": "Parent Meeting", "category": "instant", "icon": "people"},
	  {"day": 0, "start": 11, "duration": 1, "title": "Mark Assignments", "category": "tasks"}
	]}`))
	if err != nil {
		t.Fatal(err)
	}
	if c.events[0].icon != "people" || c.events[1].icon != "" {
		t.Errorf("icons: %q, %q", c.events[0].icon, c.events[1].icon)
	}
}
