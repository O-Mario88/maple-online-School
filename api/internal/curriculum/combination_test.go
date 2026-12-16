package curriculum

import (
	"encoding/json"
	"errors"
	"strings"
	"testing"
)

// s1Offer is Senior 1 as the framework sets it out (NCDC 2019, pp. 11–12): eleven compulsory subjects, General
// Science and Sign Language as alternatives, and the electives.
func s1Offer() []ClassSubject {
	return []ClassSubject{
		{1, "ENG", "English", true}, {2, "ENT", "Entrepreneurship", true}, {3, "MATH", "Mathematics", true},
		{4, "BIO", "Biology", true}, {5, "CHE", "Chemistry", true}, {6, "PHY", "Physics", true},
		{7, "GEO", "Geography", true}, {8, "HPE", "History and Political Education", true}, {9, "KIS", "Kiswahili", true},
		{10, "PE", "Physical Education", true}, {11, "RE", "Religious Education", true},
		{20, "GSC", "General Science", false}, {21, "SGN", "Sign Language", false},
		{30, "FRE", "French", false}, {31, "AGR", "Agriculture", false}, {32, "ICT", "Information and Communication Technology", false},
	}
}

func rule(t *testing.T, payload string) json.RawMessage {
	t.Helper()
	if !json.Valid([]byte(payload)) {
		t.Fatalf("bad rule %s", payload)
	}
	return json.RawMessage(payload)
}

func s1Rules(t *testing.T) []json.RawMessage {
	return []json.RawMessage{
		rule(t, `{"key":"electives-s1-s2","kind":"elective_limit","classes":["S1","S2"],"min_electives":1,"max_electives":1}`),
		rule(t, `{"key":"alt-general-science","kind":"alternative","classes":["S1","S2","S3","S4"],"subject":"GSC","replaces":["BIO","CHE","PHY"],"requires":"approved_accommodation"}`),
		rule(t, `{"key":"alt-sign-language","kind":"alternative","classes":["S1","S2","S3","S4"],"subject":"SGN","replaces":["ENG"],"requires":"approved_accommodation"}`),
		rule(t, `{"key":"electives-s3-s4","kind":"elective_limit","classes":["S3","S4"],"min_electives":1,"max_electives":2}`),
	}
}

var compulsoryS1 = []int64{1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11}

func with(ids ...int64) []int64 { return append(append([]int64{}, compulsoryS1...), ids...) }

func TestALearnerTakesEveryCompulsorySubjectAndTheClassesElectives(t *testing.T) {
	rules := ClassRulesFor("S1", s1Rules(t))
	if !rules.Checked {
		t.Fatal("S1 has CBC subject rules")
	}
	if err := CheckLearnerSubjects("S1", s1Offer(), rules, with(30)); err != nil {
		t.Errorf("eleven compulsory subjects and one elective is S1's combination: %v", err)
	}

	cases := []struct {
		name   string
		chosen []int64
		says   string
	}{
		{"a compulsory subject left out", []int64{1, 2, 3, 4, 5, 6, 7, 8, 30}, "Add Kiswahili, Physical Education and Religious Education"},
		{"no elective", with(), "Choose exactly one elective for S1 (you chose none)"},
		{"two electives", with(30, 31), "Choose exactly one elective for S1 (you chose two)"},
		{"General Science without an approved accommodation", with(30, 20), "General Science is taken in place of Biology, Chemistry and Physics only when a school arranges it"},
		{"Sign Language without an approved accommodation", with(30, 21), "Sign Language is taken in place of English only when a school arranges it"},
	}
	for _, tc := range cases {
		err := CheckLearnerSubjects("S1", s1Offer(), rules, tc.chosen)
		var bad errBadSetup
		if !errors.As(err, &bad) {
			t.Errorf("%s is refused as a bad set-up: %v", tc.name, err)
			continue
		}
		if !strings.Contains(bad.msg, tc.says) {
			t.Errorf("%s: the message says what to change.\n want: %s\n  got: %s", tc.name, tc.says, bad.msg)
		}
	}
}

func TestSeniorThreeTakesOneOrTwoElectives(t *testing.T) {
	offer := []ClassSubject{{1, "ENG", "English", true}, {3, "MATH", "Mathematics", true}, {30, "FRE", "French", false}, {31, "AGR", "Agriculture", false}, {32, "ICT", "ICT", false}}
	rules := ClassRulesFor("S3", s1Rules(t))
	for _, ok := range [][]int64{{1, 3, 30}, {1, 3, 30, 31}} {
		if err := CheckLearnerSubjects("S3", offer, rules, ok); err != nil {
			t.Errorf("%v is an S3 combination: %v", ok, err)
		}
	}
	err := CheckLearnerSubjects("S3", offer, rules, []int64{1, 3, 30, 31, 32})
	if err == nil || !strings.Contains(err.Error(), "Choose one or two electives for S3 (you chose three)") {
		t.Errorf("three electives are refused: %v", err)
	}
}

func TestAnAlternativeNeedingNoApprovalStandsInForTheSubjectsItReplaces(t *testing.T) {
	rules := ClassRulesFor("S1", []json.RawMessage{
		rule(t, `{"key":"electives-s1-s2","kind":"elective_limit","classes":["S1"],"min_electives":1,"max_electives":1}`),
		rule(t, `{"key":"alt","kind":"alternative","classes":["S1"],"subject":"GSC","replaces":["BIO","CHE","PHY"]}`),
	})
	chosen := []int64{1, 2, 3, 7, 8, 9, 10, 11, 20, 30}
	if err := CheckLearnerSubjects("S1", s1Offer(), rules, chosen); err != nil {
		t.Errorf("General Science in place of the three sciences: %v", err)
	}
	if err := CheckLearnerSubjects("S1", s1Offer(), rules, append(chosen, 4)); err == nil || !strings.Contains(err.Error(), "not alongside Biology") {
		t.Errorf("an alternative is never taken on top of the subjects it replaces: %v", err)
	}
}

func TestClassesWithoutSubjectRulesAreNotChecked(t *testing.T) {
	rules := ClassRulesFor("P7", s1Rules(t))
	if rules.Checked {
		t.Fatal("P7 has no elective rule")
	}
	if err := CheckLearnerSubjects("P7", s1Offer(), rules, []int64{1}); err != nil {
		t.Errorf("a class without rules takes any offered subjects: %v", err)
	}
}
