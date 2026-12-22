package main

import (
	"testing"
	"time"
)

func smallUsersGrowth() usersGrowthSample {
	var s usersGrowthSample
	s.Countries = []growthCountry{{Code: "KE", Users: 600, Joined: 40, Before: 30}, {Code: "UG", Users: 400, Joined: 30, Before: 20}}
	s.Summary.Roles = []roleCount{{"student", 700}, {"teacher", 100}, {"admin", 50}, {"parent", 150}}
	s.Evidence.VerifiedNow, s.Evidence.VerifiedBefore = 0.94, 0.92
	return s
}

func TestTheBulkAccountsFillWhatTheRecordsLeave(t *testing.T) {
	now := time.Date(2026, 12, 21, 12, 0, 0, 0, time.UTC)
	rec := recordedAccounts{
		roles:   map[string]int{"student": 60, "institution": 5, "admin": 2},
		country: map[string]accountAges{"UG": {total: 67, joined: 10, before: 1}},
		old:     57, verified: 65, verifiedOld: 55, today: 10,
	}
	midnight := now.Add(-15 * time.Hour)
	list, err := planAccounts(smallUsersGrowth(), nil, rec, now, midnight)
	if err != nil {
		t.Fatal(err)
	}
	roles, countries, verified, verifiedOld := map[string]int{}, map[string]accountAges{}, 0, 0
	from, fullDays := now.AddDate(0, 0, -30), 0
	for _, a := range list {
		if a.joined.Before(midnight) && !a.joined.Before(midnight.AddDate(0, 0, -30)) {
			fullDays++
		}
		roles[a.role]++
		c := countries[a.country]
		c.total++
		switch {
		case !a.joined.Before(from):
			c.joined++
		case !a.joined.Before(now.AddDate(0, 0, -60)):
			c.before++
		}
		countries[a.country] = c
		if a.verifiedAt == nil && a.joined.After(now.AddDate(0, 0, -recentDays)) {
			t.Fatalf("a newcomer never confirmed: %+v", a)
		}
		if a.verifiedAt != nil {
			verified++
			if a.verifiedAt.Before(from) {
				verifiedOld++
			}
			if a.verifiedAt.Before(a.joined) || a.lastLogin.Before(a.joined) || a.lastLogin.After(now) {
				t.Fatalf("times out of order: %+v", a)
			}
		}
	}
	if roles["student"] != 640 || roles["teacher"] != 100 || roles["institution"] != 43 || roles["parent"] != 150 {
		t.Errorf("roles: %v", roles)
	}
	if countries["KE"] != (accountAges{600, 40, 30}) || countries["UG"] != (accountAges{333, 20, 19}) {
		t.Errorf("countries: %+v", countries)
	}
	if fullDays != 70 {
		t.Errorf("%d joined in the 30 full days before today, want 70 as in the 30 days up to now", fullDays)
	}
	if verified+65 != 940 || verifiedOld+55 != 856 {
		t.Errorf("verified %d now, %d before", verified+65, verifiedOld+55)
	}
}

func TestTheRecordsCannotHoldMoreThanTheSample(t *testing.T) {
	rec := recordedAccounts{country: map[string]accountAges{"UG": {total: 500}}, roles: map[string]int{"student": 500}}
	if _, err := planAccounts(smallUsersGrowth(), nil, rec, time.Now(), time.Now()); err == nil {
		t.Error("500 Ugandan accounts don't fit in 400")
	}
}

func TestTheVisitsMakeTheFunnel(t *testing.T) {
	var s usersGrowthSample
	s.Summary.Funnel = []growthStage{
		{"visited", 240, []roleCount{{"student", 180}, {"parent", 60}}}, {"started", 100, []roleCount{{"student", 70}, {"parent", 30}}},
		{"completed", 50, []roleCount{{"student", 30}, {"parent", 20}}}, {"activated", 40, []roleCount{{"student", 25}, {"parent", 15}}}}
	s.Summary.Stops = []growthShare{{"email_verification", 55}, {"class_choice", 15}, {"claim_code", 11}, {"guardian_consent", 9}}
	s.Summary.Channels = []growthShare{{"direct", 30}, {"search", 20}}
	to := time.Date(2026, 12, 21, 12, 0, 0, 0, time.UTC)
	list, err := planVisits(s, to, 28*24*time.Hour, 1)
	if err != nil {
		t.Fatal(err)
	}
	counts, stops, channels := map[string]int{}, map[string]int{}, map[string]int{}
	for _, v := range list {
		counts["visited"]++
		if v.started != nil {
			counts["started"]++
		}
		if v.completed != nil {
			counts["completed"]++
			channels[v.source]++
		}
		if v.activated != nil {
			counts["activated"]++
		}
		if v.step != "" {
			stops[v.step]++
		}
		for _, x := range v.stops {
			stops[x]++
		}
		if v.visited.After(to) || v.step == "guardian_consent" && v.role != "student" {
			t.Fatalf("visit %+v", v)
		}
	}
	for _, f := range s.Summary.Funnel {
		if counts[f.Key] != f.Count {
			t.Errorf("%s: %d, want %d", f.Key, counts[f.Key], f.Count)
		}
	}
	for _, x := range s.Summary.Stops {
		if stops[x.Key] != x.Count {
			t.Errorf("stopped at %s: %d, want %d", x.Key, stops[x.Key], x.Count)
		}
	}
	for _, x := range s.Summary.Channels {
		if channels[x.Key] != x.Count {
			t.Errorf("came by %s: %d, want %d", x.Key, channels[x.Key], x.Count)
		}
	}
}

// D-03: the people the other samples stored join on the same days whatever hour the seeder runs, so two seeds of the
// same day give the same Users & Growth figures.
func TestTheSamplesPeopleJoinOnTheSameDaysAtAnyHour(t *testing.T) {
	early := time.Date(2026, 12, 21, 21, 30, 0, 0, time.UTC) // 00:30 in Kampala on the 22nd
	late := time.Date(2026, 12, 22, 20, 30, 0, 0, time.UTC)  // 23:30 the same day
	const people = 57
	for n := range people {
		a, b := spreadJoin(early, n, people), spreadJoin(late, n, people)
		if !a.Equal(b) {
			t.Fatalf("person %d joins at %s seeding early and %s seeding late", n, a, b)
		}
		if a.After(early) {
			t.Fatalf("person %d joins at %s, after the seeder ran at %s", n, a, early)
		}
	}
	if day := spreadJoin(early, 0, people).In(eat).Format(time.DateOnly); day != "2026-12-22" {
		t.Errorf("the first of them, whom the samples sign in as, joined today: %s", day)
	}
	if oldest := spreadJoin(early, people-1, people); early.Sub(oldest) > joinsSpread*24*time.Hour {
		t.Errorf("they are spread over %d days: the last joined %s", joinsSpread, oldest)
	}
}

// The made-up accounts never take a sample person's name, so a search for the design learner finds him and not
// 136 namesakes (audit D-12).
func TestTheMadeUpAccountsLeaveTheSamplesNamesAlone(t *testing.T) {
	list := make([]bulkAccount, 2000)
	for i := range list {
		list[i] = bulkAccount{country: "UG", name: personName("UG", i)}
	}
	taken := map[string]bool{"Daniel Okello": true, "Peter Okello": true}
	if n := countNamed(list, "Daniel Okello"); n == 0 {
		t.Fatal("the test needs the plan to name someone Daniel Okello")
	}
	named := avoidNames(list, taken)
	for _, who := range []string{"Daniel Okello", "Peter Okello"} {
		if n := countNamed(named, who); n != 0 {
			t.Errorf("%d made-up accounts are called %s", n, who)
		}
	}
	for i, a := range named {
		if a.country != list[i].country || a.name == "" {
			t.Fatalf("account %d changed more than its name: %+v", i, a)
		}
	}
	if list[0].name != personName("UG", 0) {
		t.Error("avoidNames changed the plan it was given")
	}
}

func countNamed(list []bulkAccount, name string) int {
	n := 0
	for _, a := range list {
		if a.name == name {
			n++
		}
	}
	return n
}
