package schoolreportcards

import (
	"regexp"
	"strconv"
	"strings"
	"testing"
)

func TestTheDesignsMarksGetTheDesignsGrades(t *testing.T) {
	for mark, want := range map[float64]string{92: "A+", 91: "A+", 90: "A", 86: "A", 78: "B", 73: "B", 65: "C", 58: "C", 50: "C", 48: "D", 39.9: "E"} {
		if got := gradeOf(mark, true).letter; got != want {
			t.Errorf("%v on the primary scale: got %s, want %s", mark, got, want)
		}
	}
	if got := gradeOf(92, false).letter; got != "A*" {
		t.Errorf("a secondary class keeps the NCDC scale: got %s", got)
	}
}

func TestThePrintedCardSaysWhoseScaleItsGradesAreOn(t *testing.T) {
	line := "Grades are on " + primaryScale
	if got := string(cardDocument(cardJSON{School: "Hill School", Scale: primaryScale}, "")); !strings.Contains(got, line) {
		t.Errorf("the card doesn't say %q", line)
	}
	if got := string(cardDocument(cardJSON{School: "Hill School"}, "")); strings.Contains(got, "Grades are on") {
		t.Error("a card signed before scales were named says nothing about one")
	}
}

func TestAPrintedCorrectionSaysItReplacesACard(t *testing.T) {
	if !strings.Contains(string(cardDocument(cardJSON{Edition: 2}, "")), "Corrected card, edition 2") {
		t.Error("the corrected card doesn't say so")
	}
	if strings.Contains(string(cardDocument(cardJSON{Edition: 1}, "")), "Corrected") {
		t.Error("a first edition says it corrects nothing")
	}
}

func TestThePrintedCardNamesWorkThatWasNotAssessed(t *testing.T) {
	got := string(cardDocument(cardJSON{School: "Hill School", NotAssessed: []string{"Measuring the garden"}}, ""))
	if !strings.Contains(got, "Set this term and not assessed") || !strings.Contains(got, "Measuring the garden") {
		t.Error("the card doesn't name the practical nobody assessed")
	}
	if strings.Contains(string(cardDocument(cardJSON{School: "Hill School"}, "")), "not assessed") {
		t.Error("a complete term says nothing is missing")
	}
}

// The heading row is clear of the line under it, and the card carries a code that opens Maple's check of it (audit A08).
func TestThePrintedCardHasAClearHeadingAndACode(t *testing.T) {
	card := cardJSON{School: "Hill School", Verification: "MLP-2026-T3-S1-ABCDE", VerifyPath: "/verify?id=MLP-2026-T3-S1-ABCDE"}
	got := string(cardDocument(card, "https://maple.test/"))
	heading := regexp.MustCompile(`50 (\d+) Td \(Subject\) Tj`).FindStringSubmatch(got)
	rule := regexp.MustCompile(`0\.8 w 50 (\d+) m`).FindStringSubmatch(got)
	if heading == nil || rule == nil {
		t.Fatalf("no heading row or line: %v %v", heading, rule)
	}
	text, _ := strconv.Atoi(heading[1])
	line, _ := strconv.Atoi(rule[1])
	if line >= text {
		t.Errorf("the line at %d runs through the heading at %d", line, text)
	}
	if !strings.Contains(got, " re f\n") {
		t.Error("the card has no code")
	}
	if strings.Contains(string(cardDocument(cardJSON{School: "Hill School"}, "https://maple.test")), " re f\n") {
		t.Error("a card not yet published has a code")
	}
}
