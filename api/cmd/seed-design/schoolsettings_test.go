package main

import (
	"encoding/json"
	"fmt"
	"strings"
	"testing"
	"time"
)

const schoolSettingsSampleJSON = `{
	"settings": {
		"users": [
			{"n": 1, "name": "Mary Namaganda", "email": "mary@mapleschool.ac.ug", "role": "Principal", "status": "Active", "last": "Today, 10:24 AM", "avatar": {"$asset": "assets/images/mock/pp-mary.png"}},
			{"n": 2, "name": "Peter Okello", "email": "peter@mapleschool.ac.ug", "role": "Deputy Head (DOS)", "status": "Active", "last": "Today, 9:15 AM", "avatar": null},
			{"n": 3, "name": "Ruth Achieng", "email": "ruth@mapleschool.ac.ug", "role": "Bursar", "status": "Active", "last": "Today, 8:30 AM", "avatar": null},
			{"n": 5, "name": "Sarah Nabwire", "email": "sarah@mapleschool.ac.ug", "role": "Safeguarding Lead", "status": "Active", "last": "Oct 18, 2026", "avatar": null},
			{"n": 9, "name": "Peter Ajok", "email": "peter.ajok@mapleschool.ac.ug", "role": "Teacher", "status": "Pending", "last": "Oct 15, 2026", "avatar": null}
		],
		"roles": ["Bursar", "Principal"],
		"permissions": {
			"Finance": [["Record and confirm student payments", true], ["Edit chart of accounts", false]],
			"Academic": [["View marks and report cards", true]]
		},
		"plan": {"features": ["Up to 700 learners (486 used)", "Full double-entry accounting", "Priority support"]},
		"log": [
			{"n": 1, "when": "Oct 18, 10:24 AM", "user": "Mary N.", "action": "Updated student record", "detail": "Daniel Okello (P4A)", "ip": "41.220.15.8"},
			{"n": 3, "when": "Oct 18, 08:30 AM", "user": "Bursar", "action": "Approved payment", "detail": "Supplier: ABC Stationery", "ip": "41.220.15.8"},
			{"n": 8, "when": "Oct 16, 10:20 AM", "user": "System", "action": "Login successful", "detail": "Mary N.", "ip": "41.220.15.8"}
		]
	}
}`

func schoolSettingsSample(t *testing.T) schoolSettingsSeed {
	t.Helper()
	s, err := schoolSettingsFromExport(json.RawMessage(schoolSettingsSampleJSON))
	if err != nil {
		t.Fatal(err)
	}
	return s
}

func TestTheSamplesPeopleTakeMaplesPositions(t *testing.T) {
	s := schoolSettingsSample(t)
	got := map[string]string{}
	for _, p := range s.people {
		got[p.name] = strings.TrimSpace(fmt.Sprintln(p.roles, p.finance, p.status))
	}
	want := map[string]string{
		"Mary Namaganda": "[headteacher] [] active",
		"Peter Okello":   "[deputy dos] [] active",
		"Ruth Achieng":   "[] [bursar] active",
		"Sarah Nabwire":  "[counselor] [] active",
		"Peter Ajok":     "[class_teacher] [] pending",
	}
	for name, w := range want {
		if got[name] != w {
			t.Errorf("%s: %s, want %s", name, got[name], w)
		}
	}
	if _, err := schoolSettingsFromExport(json.RawMessage(`{"settings": {"users": [{"name": "X", "email": "x@y.z", "role": "Janitor", "status": "Active", "last": "Today, 9:00 AM"}], "roles": ["Bursar"], "log": []}}`)); err == nil {
		t.Error("a role Maple has no position for was seeded")
	}
}

func TestTheSamplesTimesAreReadOnItsDay(t *testing.T) {
	s := schoolSettingsSample(t)
	eat := time.FixedZone("EAT", 3*60*60)
	for _, p := range s.people {
		switch p.name {
		case "Mary Namaganda":
			if p.lastLogin == nil || !p.lastLogin.Equal(time.Date(2026, 10, 18, 10, 24, 0, 0, eat)) {
				t.Errorf("Mary's sign-in: %v", p.lastLogin)
			}
		case "Peter Ajok":
			if p.lastLogin != nil || !p.since.Equal(time.Date(2026, 10, 15, 12, 0, 0, 0, eat)) {
				t.Errorf("an invitation is when they were invited, not a sign-in: %v %v", p.lastLogin, p.since)
			}
		}
	}
	first := s.log[0]
	if first.Action != "Login successful" || first.Kind != "logins" || first.Actor != "System" || first.actorName != "Mary Namaganda" || !first.At.Equal(time.Date(2026, 10, 16, 10, 20, 0, 0, eat)) {
		t.Errorf("the log is written oldest first, sign-ins by Maple: %+v", first)
	}
	if bursar := s.log[1]; bursar.Kind != "payments" || bursar.actorName != "Ruth Achieng" {
		t.Errorf("the Bursar's entry is Ruth's: %+v", bursar)
	}
}

func TestTheBursarsSampleSwitchesFitThePolicy(t *testing.T) {
	s := schoolSettingsSample(t)
	if fmt.Sprint(s.bursarOff) != "[finance.chart]" {
		t.Errorf("the bursar's switches turned off: %v", s.bursarOff)
	}
	if fmt.Sprint(s.bursarLocked) != "[View marks and report cards]" {
		t.Errorf("the sample allows the bursar what Maple doesn't: %v", s.bursarLocked)
	}
	if fmt.Sprint(s.highlights) != "[Full double-entry accounting Priority support]" {
		t.Errorf("the plan card's lines after the learners: %v", s.highlights)
	}
}
