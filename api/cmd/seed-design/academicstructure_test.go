package main

import (
	"slices"
	"strings"
	"testing"
)

// The Academic Structure sample is the one Edwin's mockup of 23 Dec 2026 draws: 2 campuses, 3 years, 14 streams,
// 24 subjects, 3 scales and 4 competency frameworks, the first NCDC's RACE grid.
func TestTheAcademicStructureSampleMatchesTheMockupsCounts(t *testing.T) {
	if len(academicCampuses) != 2 || len(academicYears) != 3 || len(academicStreams) != 14 || len(academicSubjects) != 24 || len(academicScales) != 3 {
		t.Fatalf("campuses %d, years %d, streams %d, subjects %d, scales %d", len(academicCampuses), len(academicYears), len(academicStreams), len(academicSubjects), len(academicScales))
	}
	if len(academicFrameworks) != 4 || academicFrameworks[0].source != "ncdc" || len(academicFrameworks[0].areas) != 4 {
		t.Errorf("frameworks %d, the first %+v", len(academicFrameworks), academicFrameworks[0])
	}
	for _, f := range academicFrameworks[1:] {
		if f.source != "maple" {
			t.Errorf("%s is Maple's own and says it is %s's", f.name, f.source)
		}
	}
	current := 0
	for _, y := range academicYears {
		if y.current {
			current++
		}
	}
	if current != 1 {
		t.Errorf("%d current years", current)
	}
}

func TestEveryStreamAndSubjectOfTheSampleIsNamedOnce(t *testing.T) {
	seen := map[string]bool{}
	for _, s := range academicStreams {
		if seen[s.name] || s.class == "" || s.teacher == "" || s.seats <= 0 {
			t.Errorf("stream %+v", s)
		}
		seen[s.name] = true
	}
	codes := map[string]bool{}
	for _, s := range academicSubjects {
		if seen[s.subject] || codes[s.code] || s.code == "" || !slices.Contains([]string{"sciences", "languages", "humanities", "technology", "applied"}, s.department) {
			t.Errorf("subject %+v", s)
		}
		seen[s.subject], codes[s.code] = true, true
		for _, class := range strings.Fields(s.required) {
			if !slices.Contains(strings.Fields(s.offered), class) {
				t.Errorf("%s is required in %s without being offered there", s.subject, class)
			}
		}
	}
}

// The mockup's first page of the O-Level matrix, in its order.
func TestTheOLevelMatrixOpensOnTheMockupsSevenSubjects(t *testing.T) {
	var codes []string
	for _, s := range academicSubjects {
		if s.periods["O"] > 0 {
			codes = append(codes, s.code)
		}
	}
	slices.SortFunc(codes, func(a, b string) int { return strings.Compare(a[len(a)-3:], b[len(b)-3:]) })
	want := []string{"MTC-101", "ENG-102", "BIO-201", "PHY-202", "CHE-203", "ICT-301", "AGR-304"}
	if len(codes) < len(want) || !slices.Equal(codes[:len(want)], want) {
		t.Errorf("the O-Level matrix opens on %v", codes)
	}
}

func TestEachSampleScaleCoversEveryMarkOnce(t *testing.T) {
	for _, s := range academicScales {
		next := 100
		for _, b := range s.bands {
			if b.max != next || b.min > b.max {
				t.Errorf("%s: band %s runs %d to %d, expected to end at %d", s.name, b.label, b.min, b.max, next)
			}
			next = b.min - 1
		}
		if next != -1 {
			t.Errorf("%s stops at %d", s.name, next+1)
		}
	}
}
