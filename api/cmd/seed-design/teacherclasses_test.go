package main

import (
	"encoding/json"
	"testing"
)

func TestTeacherClassesFromExport(t *testing.T) {
	raw := json.RawMessage(`{
		"classes": [
			{
				"title": "O-Level Mathematics",
				"subtitle": "O-Level • Mathematics",
				"thumb": {"$asset": "assets/maths.jpg"},
				"studentsCount": 32,
				"capacity": 50,
				"joinCode": "482 915",
				"termTitle": "Term 3 (2026)",
				"termDates": "1 Oct – 20 Dec",
				"status": "Active"
			}
		]
	}`)
	got, err := teacherClassesFromExport(raw)
	if err != nil {
		t.Fatalf("teacherClassesFromExport: %v", err)
	}
	// 1 active from export + 1 draft + 2 archived = 4
	if len(got.spaces) != 4 {
		t.Fatalf("expected 4 spaces, got %d", len(got.spaces))
	}
	if got.spaces[0].grade != "O-Level" || got.spaces[0].subject != "Mathematics" || got.spaces[0].joinCode != "482 915" {
		t.Fatalf("unexpected first space: %+v", got.spaces[0])
	}
	if got.assets["teacher-classes/maths.jpg"] != "assets/maths.jpg" {
		t.Fatalf("unexpected asset map: %+v", got.assets)
	}
}
