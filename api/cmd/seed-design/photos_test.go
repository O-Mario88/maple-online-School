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
