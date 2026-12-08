package main

import (
	"encoding/json"
	"testing"
	"time"
)

func learnerPagesWith(learner string) pagesExport {
	return pagesExport{Pages: map[string]json.RawMessage{"learner": json.RawMessage(learner)}}
}

const counsellingSample = `{"careerCompass": {"counseling": {
	"included": 2, "credits": 1, "pricePerSessionUGX": 45000,
	"counselors": [
		{"id": "c1", "name": "Dr. A", "title": "Career Counselor · Health", "photo": {"$asset": "assets/images/mock/cc-co-a.png"},
		 "areas": ["health"], "languages": ["English", "Luganda"], "location": "Kampala, Uganda", "about": "Helps with health careers.",
		 "focus": ["Healthcare"], "checked": "Credentials verified by Maple · Sep 2026", "rating": 4.9, "sessions": 312},
		{"id": "c2", "name": "Mr. B", "title": "Career Counselor · ICT", "photo": {"$asset": "assets/images/mock/cc-co-b.png"},
		 "areas": ["engineering"], "languages": ["English"], "location": "Mbarara, Uganda", "about": "Helps with ICT.",
		 "focus": ["Technology & ICT"], "checked": "Credentials verified by Maple · Aug 2026", "rating": 4.8, "sessions": 245}
	],
	"slots": [
		{"id": "s1", "counselorId": "c1", "at": "2026-11-10T16:00"},
		{"id": "s4", "counselorId": "c2", "at": "2026-11-11T15:00"},
		{"id": "s6", "counselorId": "c1", "at": "2026-11-19T15:00"}
	],
	"booked": [{"id": "session-s1", "slotId": "s1", "counselorId": "c1", "at": "2026-11-10T16:00", "topic": "Choosing A-Level subjects"}],
	"topics": ["Exploring careers", "Choosing A-Level subjects"]
}}}`

func TestTheCounsellorsComeFromTheSample(t *testing.T) {
	eat := time.FixedZone("EAT", 3*60*60)
	now := time.Date(2026, 12, 8, 22, 0, 0, 0, eat)
	got, err := sampleCounselling(learnerPagesWith(counsellingSample), now)
	if err != nil {
		t.Fatal(err)
	}
	if len(got.counsellors) != 2 {
		t.Fatalf("counsellors = %d, want 2", len(got.counsellors))
	}
	a := got.counsellors[0]
	if a.Name != "Dr. A" || a.Photo != "counsellors/c1.png" || a.Verified.Format("2006-01") != "2026-09" || len(a.Languages) != 2 || a.Focus[0] != "Healthcare" {
		t.Errorf("first counsellor = %+v", a)
	}
	if got.pictures["counsellors/c1.png"] != "assets/images/mock/cc-co-a.png" || got.pictures["counsellors/c2.png"] != "assets/images/mock/cc-co-b.png" {
		t.Errorf("pictures = %v", got.pictures)
	}
	if len(got.slots) != 3 {
		t.Fatalf("slots = %d, want 3", len(got.slots))
	}
	first := got.slots[0]
	if want := time.Date(2026, 12, 9, 16, 0, 0, 0, eat); !first.At.Equal(want) || first.Counsellor != "c1" {
		t.Errorf("the first time falls tomorrow at the sample's hour: %v, want %v", first.At, want)
	}
	if want := time.Date(2026, 12, 18, 15, 0, 0, 0, eat); !got.slots[2].At.Equal(want) {
		t.Errorf("later times keep their distance from the first: %v, want %v", got.slots[2].At, want)
	}
	for _, s := range got.slots {
		if !s.At.After(now) {
			t.Errorf("a time is already past: %v", s.At)
		}
	}
	if len(got.booked) != 1 || got.booked[0].Slot != "s1" || got.booked[0].Topic != "Choosing A-Level subjects" {
		t.Errorf("the design learner keeps their booking: %+v", got.booked)
	}

	if _, err := sampleCounselling(learnerPagesWith(`{"careerCompass": {}}`), now); err == nil {
		t.Error("a sample with no counsellors is accepted")
	}
	if _, err := sampleCounselling(learnerPagesWith(`{"careerCompass": {"counseling": {"counselors": [{"id": "c1", "name": "X", "photo": {"$asset": "a.png"}}],
		"slots": [{"id": "s1", "counselorId": "c9", "at": "2026-11-10T16:00"}], "booked": []}}}`), now); err == nil {
		t.Error("a time with no such counsellor is accepted")
	}
}
