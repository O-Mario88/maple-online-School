package main

import (
	"encoding/json"
	"strings"
	"testing"
)

func cohortExport(cohort string) pagesExport {
	return pagesExport{Pages: map[string]json.RawMessage{"publicPages": json.RawMessage(`{"schoolResultsCohort": ` + cohort + `}`)}}
}

const sampleCohort = `[{"school": "Riverside High School", "teacher": "Agnes Kabugo", "subject": "Mathematics", "learners": [
  {"name": "Amina Akello", "marks": [{"percent": 52, "daysAgo": 75}, {"percent": 61, "daysAgo": 9}], "absent": [3], "late": [7]},
  {"name": "Brian Kato", "marks": [{"percent": 48, "daysAgo": 75}], "absent": [], "late": []}]}]`

func TestTheResultsCohortComesFromTheSample(t *testing.T) {
	schools, err := cohortFromExport(cohortExport(sampleCohort))
	if err != nil {
		t.Fatal(err)
	}
	if len(schools) != 1 || schools[0].School != "Riverside High School" || schools[0].Teacher != "Agnes Kabugo" || len(schools[0].Learners) != 2 {
		t.Fatalf("the school, its teacher and its learners: %+v", schools)
	}
	amina := schools[0].Learners[0]
	if len(amina.Marks) != 2 || amina.Marks[1].Percent != 61 || amina.Marks[1].DaysAgo != 9 {
		t.Errorf("each learner's marks with when they were handed in: %+v", amina.Marks)
	}
	for day, want := range map[int]string{3: "absent", 7: "late", 0: "present", 19: "present"} {
		if got := dayStatus(amina, day); got != want {
			t.Errorf("register day %d: %s, want %s", day, got, want)
		}
	}
}

func TestTheResultsCohortMustBeWhole(t *testing.T) {
	for name, cohort := range map[string]string{
		"no cohort":              `[]`,
		"no school":              `[{"school": "", "teacher": "T", "subject": "Mathematics", "learners": [{"name": "A", "marks": [], "absent": [], "late": []}]}]`,
		"no teacher":             `[{"school": "S", "teacher": "", "subject": "Mathematics", "learners": [{"name": "A", "marks": [], "absent": [], "late": []}]}]`,
		"no learners":            `[{"school": "S", "teacher": "T", "subject": "Mathematics", "learners": []}]`,
		"a mark over 100%":       `[{"school": "S", "teacher": "T", "subject": "Mathematics", "learners": [{"name": "A", "marks": [{"percent": 101, "daysAgo": 3}], "absent": [], "late": []}]}]`,
		"work from tomorrow":     `[{"school": "S", "teacher": "T", "subject": "Mathematics", "learners": [{"name": "A", "marks": [{"percent": 50, "daysAgo": -1}], "absent": [], "late": []}]}]`,
		"a day off the register": `[{"school": "S", "teacher": "T", "subject": "Mathematics", "learners": [{"name": "A", "marks": [], "absent": [20], "late": []}]}]`,
	} {
		if _, err := cohortFromExport(cohortExport(cohort)); err == nil {
			t.Errorf("%s: want an error", name)
		}
	}
	if _, err := cohortFromExport(pagesExport{Pages: map[string]json.RawMessage{"publicPages": json.RawMessage(`{}`)}}); err == nil || !strings.Contains(err.Error(), "schoolResultsCohort") {
		t.Errorf("an export without the cohort says so: %v", err)
	}
}
