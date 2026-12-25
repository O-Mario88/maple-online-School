package main

import (
	"strings"
	"testing"

	"github.com/O-Mario88/maple-online-School/api/internal/curriculum/syllabus"
)

// pilotTopic finds a topic of the pilot's syllabus file by its code.
func pilotTopic(t *testing.T, code string) syllabus.Topic {
	t.Helper()
	names, err := syllabus.Files(pilotSyllabusSet)
	if err != nil {
		t.Fatal(err)
	}
	for _, name := range names {
		if !strings.HasSuffix(name, pilotSyllabusFile) {
			continue
		}
		f, err := syllabus.Load(name)
		if err != nil {
			t.Fatal(err)
		}
		for _, topic := range f.Topics {
			if topic.Code == code {
				return topic
			}
		}
	}
	t.Fatalf("the syllabus has no topic %s", code)
	return syllabus.Topic{}
}

func TestThePilotsTasksAreInTheSyllabus(t *testing.T) {
	business := pilotTopic(t, strings.TrimSuffix(pilotTaskCode, "-aoi"))
	if business.Integration == nil || business.Integration.SecondPart == nil {
		t.Fatalf("%s is an Activity of Integration with a second part", pilotTaskCode)
	}
	if business.Transfer == nil || strings.TrimSuffix(pilotTransferCode, "-transfer") != business.Code {
		t.Fatalf("%s is the follow-up task of the same topic", pilotTransferCode)
	}
	earlier := pilotTopic(t, strings.TrimSuffix(pilotEarlierCode, "-aoi"))
	if earlier.Integration == nil || earlier.Code != pilotTutorTopic {
		t.Fatalf("%s is an Activity of Integration of the topic the tutor set work on", pilotEarlierCode)
	}
}

func TestThePilotsAnswersGiveEveryKindOfEvidenceTheirTaskAsks(t *testing.T) {
	business := pilotTopic(t, strings.TrimSuffix(pilotTaskCode, "-aoi"))
	earlier := pilotTopic(t, strings.TrimSuffix(pilotEarlierCode, "-aoi"))
	for _, c := range []struct {
		name    string
		kinds   []string
		answers []pilotAnswer
	}{
		{"the task", business.Integration.Evidence, []pilotAnswer{maizeStrong, maizeFair, maizeWeak, maizeDraft}},
		{"the follow-up task", business.Transfer.Evidence, []pilotAnswer{printerStrong, printerFair}},
		{"the earlier task", earlier.Integration.Evidence, []pilotAnswer{fenceStrong, fenceFirstTry}},
	} {
		for i, a := range c.answers {
			if len(a.evidence) != len(c.kinds) {
				t.Errorf("%s, answer %d: evidence of %d kinds, the task asks %v", c.name, i, len(a.evidence), c.kinds)
			}
			for _, kind := range c.kinds {
				if _, ok := a.evidence[kind]; !ok {
					t.Errorf("%s, answer %d: no %s", c.name, i, kind)
				}
			}
		}
	}
}

func TestOnlyWorkHandedInOnTheTaskAnswersItsSecondPart(t *testing.T) {
	for i, a := range []pilotAnswer{maizeStrong, maizeFair, maizeWeak} {
		if a.second == "" || a.understanding == "" {
			t.Errorf("answer %d to the task: an Understand step and a second part", i)
		}
	}
	for i, a := range []pilotAnswer{maizeDraft, printerStrong, printerFair, fenceStrong, fenceFirstTry} {
		if a.second != "" {
			t.Errorf("answer %d: a draft and a task with no second part answer none", i)
		}
	}
	if maizeDraft.response != "" {
		t.Error("the draft stops before its answer")
	}
}

func TestALevelEarnsAllHalfOrNoneOfACriterionsMarks(t *testing.T) {
	for _, c := range []struct {
		level string
		max   int16
		want  int16
	}{
		{levelDemo, 6, 6}, {levelDev, 6, 3}, {levelFurther, 6, 0},
		{levelDemo, 3, 3}, {levelDev, 3, 2}, {levelFurther, 3, 0},
	} {
		if got := pilotMarks(c.level, c.max); got != c.want {
			t.Errorf("%s of %d: %d marks, want %d", c.level, c.max, got, c.want)
		}
	}
}

func TestASampleSchemeTopicOfAClassWithASyllabusMustBeTheSyllabuss(t *testing.T) {
	inSyllabus := map[string]string{"Number Bases": "Identify numbers in any base using an abacus.", "Bearings": "Know the compass points."}
	for _, c := range []struct {
		name      string
		syllabus  map[string]string
		topic     exportedSchemeTopic
		wantError string
	}{
		{"a class with no syllabus takes the sample's topics", nil, exportedSchemeTopic{Title: "Algebraic Expressions", Objectives: []string{"Simplify"}}, ""},
		{"the syllabus's topic and first outcome", inSyllabus, exportedSchemeTopic{Title: "Number Bases", Objectives: []string{"Identify numbers in any base using an abacus."}}, ""},
		{"a topic the syllabus has not", inSyllabus, exportedSchemeTopic{Title: "Algebraic Expressions", Objectives: []string{"Simplify"}}, "is not a topic of the syllabus"},
		{"another first objective", inSyllabus, exportedSchemeTopic{Title: "Bearings", Objectives: []string{"Use bearings"}}, "first objective"},
		{"no objective", inSyllabus, exportedSchemeTopic{Title: "Bearings"}, "first objective"},
	} {
		err := checkSchemeTopic("S1 Mathematics", c.syllabus, c.topic)
		switch {
		case c.wantError == "" && err != nil:
			t.Errorf("%s: %v", c.name, err)
		case c.wantError != "" && (err == nil || !strings.Contains(err.Error(), c.wantError)):
			t.Errorf("%s: got %v, want an error saying %q", c.name, err, c.wantError)
		}
	}
}
