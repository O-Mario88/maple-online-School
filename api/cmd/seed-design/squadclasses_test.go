package main

import (
	"encoding/json"
	"testing"
)

// A cut of the learner's Squad page sample as the app exports it.
const squadExport = `{"squadRoom": {"squads": [
  {"id": "o-level-maths-crew", "name": "O-Level Maths Crew", "level": "S3", "subject": "Mathematics", "moderator": "Ms. Achieng", "members": ["grace", "daniel", "aisha"]},
  {"id": "science-explorers", "name": "Science Explorers", "level": "S3", "subject": "Biology", "moderator": "Ms. Nambasa", "members": ["aisha", "daniel"]}],
  "discover": [
  {"id": "o-level-maths-crew", "name": "O-Level Maths Crew", "level": "S3", "subject": "Mathematics", "members": 3, "max": 8, "mine": true},
  {"id": "science-explorers", "name": "Science Explorers", "level": "S3", "subject": "Biology", "members": 2, "max": 8, "mine": true},
  {"id": "equation-solvers", "name": "Equation Solvers", "level": "S3", "subject": "Mathematics", "members": 3, "max": 8, "mine": false}]}}`

func squadFixture(export string) (squadSample, error) {
	return squadSampleFromExport(pagesExport{Pages: map[string]json.RawMessage{"learner": json.RawMessage(export)}})
}

// Edwin, 24 December 2026: the sample squads "should belong to a class".
func TestTheSampleSquadsAreReadWithTheClassEachBelongsTo(t *testing.T) {
	s, err := squadFixture(squadExport)
	if err != nil {
		t.Fatal(err)
	}
	if len(s.Squads) != 2 || s.Squads[1].Slug != "science-explorers" || s.Squads[1].Level != "S3" || s.Squads[1].Subject != "Biology" ||
		s.Squads[1].Moderator != "Ms. Nambasa" || len(s.Squads[1].Members) != 2 {
		t.Fatalf("the squads: %+v", s.Squads)
	}
	if others := s.others(); len(others) != 1 || others[0].Slug != "equation-solvers" || others[0].Members != 3 {
		t.Fatalf("the class's other squads: %+v", others)
	}
	if len(s.Discover) != 3 || s.Discover[0].Slug != "o-level-maths-crew" || s.Discover[0].Members != 3 || !s.Discover[0].Mine ||
		s.Discover[0].Max != 8 {
		t.Fatalf("the squads the learner discovers: %+v", s.Discover)
	}
}

func TestASampleSquadThatFitsNoOneClassIsRefused(t *testing.T) {
	for name, export := range map[string]string{
		"no squad page": `{}`,
		"no squads":     `{"squadRoom": {"squads": []}}`,
		"no subject":    `{"squadRoom": {"squads": [{"id": "a", "name": "A", "level": "S3", "subject": "", "moderator": "Ms. Achieng", "members": ["x"]}]}}`,
		"no level":      `{"squadRoom": {"squads": [{"id": "a", "name": "A", "level": " ", "subject": "Biology", "moderator": "Ms. Achieng", "members": ["x"]}]}}`,
		"no teacher":    `{"squadRoom": {"squads": [{"id": "a", "name": "A", "level": "S3", "subject": "Biology", "moderator": "", "members": ["x"]}]}}`,
		// A learner stands in one squad of a class at a time, so two of the learner's squads cannot share a class.
		"two squads of one class": `{"squadRoom": {"squads": [
		  {"id": "a", "name": "A", "level": "S3", "subject": "Biology", "moderator": "Ms. Nambasa", "members": ["x"]},
		  {"id": "b", "name": "B", "level": "S3", "subject": "Biology", "moderator": "Ms. Nambasa", "members": ["x"]}]}}`,
		// What the page lists must be the squads the classes hold, each with its size.
		"a list that leaves a squad out": `{"squadRoom": {"squads": [
		  {"id": "a", "name": "A", "level": "S3", "subject": "Biology", "moderator": "Ms. Nambasa", "members": ["x"]}], "discover": []}}`,
		"a list with another size": `{"squadRoom": {"squads": [
		  {"id": "a", "name": "A", "level": "S3", "subject": "Biology", "moderator": "Ms. Nambasa", "members": ["x"]}],
		  "discover": [{"id": "a", "name": "A", "level": "S3", "subject": "Biology", "members": 4, "max": 8, "mine": true}]}}`,
		"a squad larger than it may be": `{"squadRoom": {"squads": [
		  {"id": "a", "name": "A", "level": "S3", "subject": "Biology", "moderator": "Ms. Nambasa", "members": ["x"]}],
		  "discover": [{"id": "a", "name": "A", "level": "S3", "subject": "Biology", "members": 1, "max": 0, "mine": true}]}}`,
		// Another squad of the class is made in that class, so one of the learner's own squads must name it.
		"another squad of a class the learner has none in": `{"squadRoom": {"squads": [
		  {"id": "a", "name": "A", "level": "S3", "subject": "Biology", "moderator": "Ms. Nambasa", "members": ["x"]}],
		  "discover": [{"id": "a", "name": "A", "level": "S3", "subject": "Biology", "members": 1, "max": 8, "mine": true},
		    {"id": "b", "name": "B", "level": "S3", "subject": "Chemistry", "members": 1, "max": 8, "mine": false}]}}`,
	} {
		if _, err := squadFixture(export); err == nil {
			t.Errorf("%s: stored without complaint", name)
		}
	}
}

// The squads' stand-in members join the learner's classes for the Squad page only: the other samples keep the
// learners they were written with, so a stand-in is the last to be picked for them.
func TestTheSquadsStandInsComeAfterTheOtherLevelMates(t *testing.T) {
	got := standInsLast([]int64{6, 7, 131, 132, 267, 268}, map[int64]bool{131: true, 132: true})
	want := []int64{6, 7, 267, 268, 131, 132}
	if len(got) != len(want) {
		t.Fatalf("got %v", got)
	}
	for i := range want {
		if got[i] != want[i] {
			t.Fatalf("got %v, want %v", got, want)
		}
	}
	if same := standInsLast([]int64{3, 1, 2}, nil); same[0] != 3 || same[1] != 1 || same[2] != 2 {
		t.Errorf("with no stand-ins the order changed: %v", same)
	}
}
