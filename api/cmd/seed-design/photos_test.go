package main

import (
	"encoding/json"
	"testing"
)

func TestTheDesignLearnerAndTeacherWearTheirSamplePhotos(t *testing.T) {
	pages := pagesExport{Pages: map[string]json.RawMessage{
		"learner": json.RawMessage(`{"learnerHome": {"avatar": {"$asset": "assets/images/mock/role-daniel.png"}}}`),
		"teacher": json.RawMessage(`{"teacherHome": {"me": {"name": "Sarah N.", "avatar": {"$asset": "assets/images/mock/teacher-home-sarah.png"}}}}`),
	}}
	got, err := accountPhotosFromExport(pages)
	if err != nil {
		t.Fatal(err)
	}
	want := map[string]accountPhoto{
		"student": {key: "people/role-daniel.png", path: "assets/images/mock/role-daniel.png"},
		"teacher": {key: "people/teacher-home-sarah.png", path: "assets/images/mock/teacher-home-sarah.png"},
	}
	if len(got) != len(want) || got["student"] != want["student"] || got["teacher"] != want["teacher"] {
		t.Errorf("each account's photo as a site image: got %+v", got)
	}
	if _, err := accountPhotosFromExport(pagesExport{Pages: map[string]json.RawMessage{"learner": json.RawMessage(`{}`)}}); err == nil {
		t.Error("an export without the sample photos is refused")
	}
}

// The Student Ledger's Primary 4A Daniel wears the ledger sample's photo, on his own account (not the design learner's).
func TestTheLedgerLearnerWearsTheLedgerSamplesPhoto(t *testing.T) {
	pages := pagesExport{Pages: map[string]json.RawMessage{
		"schoolAdmin": json.RawMessage(`{"ledger": {"student": {"name": "Daniel Okello", "avatar": {"$asset": "assets/images/mock/pp-daniel.png"}}}}`),
	}}
	name, photo, err := ledgerPhotoFromExport(pages)
	if err != nil || name != "Daniel Okello" || photo != (accountPhoto{key: "people/pp-daniel.png", path: "assets/images/mock/pp-daniel.png"}) {
		t.Errorf("ledgerPhotoFromExport = %q, %+v, %v", name, photo, err)
	}
	if _, _, err := ledgerPhotoFromExport(pagesExport{Pages: map[string]json.RawMessage{"schoolAdmin": json.RawMessage(`{}`)}}); err == nil {
		t.Error("a ledger sample without a photo is refused")
	}
}
