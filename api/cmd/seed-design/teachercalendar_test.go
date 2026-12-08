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
