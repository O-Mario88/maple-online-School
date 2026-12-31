package main

import (
	"encoding/json"
	"testing"
)

func TestTheFamilysWeekIsReadFromTheDesignsFeed(t *testing.T) {
	days, err := familyDays(json.RawMessage(`{"attendanceFeed": [
		{"day": "Fri 30 Oct", "status": "present", "detail": "Arrived 07:42"}, {"day": "Thu 29 Oct", "status": "present", "detail": "Arrived 07:50"},
		{"day": "Wed 28 Oct", "status": "late", "detail": "Arrived 08:21 · bus delay"}, {"day": "Tue 27 Oct", "status": "excused", "detail": "Sick · excused by you"},
		{"day": "Mon 26 Oct", "status": "present", "detail": "Arrived 07:38"}]}`))
	if err != nil {
		t.Fatal(err)
	}
	for day, want := range map[string]familyDay{
		"Mon": {arrived: "07:38"}, "Tue": {reason: "Sick"}, "Wed": {arrived: "08:21", late: true, reason: "Family", note: "bus delay"}, "Fri": {arrived: "07:42"},
	} {
		if days[day] != want {
			t.Errorf("%s: %+v, want %+v", day, days[day], want)
		}
	}
	if _, err := familyDays(json.RawMessage(`{"attendanceFeed": []}`)); err == nil {
		t.Error("a feed with no week is refused")
	}
}
