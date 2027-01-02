package main

import (
	"encoding/json"
	"slices"
	"testing"
	"time"
)

func TestTheSquadsClassIsAlwaysOver(t *testing.T) {
	zone := time.FixedZone("EAT", 3*60*60)
	for _, c := range []struct{ now, want string }{
		{"2027-01-02T07:00:00Z", "2027-01-01T10:00:00+03:00"},
		{"2027-01-02T07:39:00Z", "2027-01-01T10:00:00+03:00"},
		{"2027-01-02T07:41:00Z", "2027-01-02T10:00:00+03:00"},
		{"2027-01-01T22:00:00Z", "2027-01-01T10:00:00+03:00"},
	} {
		now, err := time.Parse(time.RFC3339, c.now)
		if err != nil {
			t.Fatal(err)
		}
		if got := lastClassTime(now, zone).Format(time.RFC3339); got != c.want {
			t.Errorf("at %s the class was at %s, want %s", c.now, got, c.want)
		}
	}
}

func TestWhoeverStandsInForTheSamplesLearnerCameToTheClass(t *testing.T) {
	var o classOffer
	if err := json.Unmarshal([]byte(`{"title": "Percentages", "groups": [[{"name": "Amina Nakato"}, {"name": "Daniel Okello"}], [{"name": "Denis Opio"}]]}`), &o); err != nil {
		t.Fatal(err)
	}
	if got := o.came("Daniel Okello", "Ronald Ochieng"); !slices.Equal(got, []string{"Amina Nakato", "Ronald Ochieng", "Denis Opio"}) {
		t.Errorf("who came: %v", got)
	}
}
