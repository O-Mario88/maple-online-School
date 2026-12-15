package main

import (
	"encoding/json"
	"slices"
	"testing"
)

const sampleWizard = `{
  "roles": [{"key": "learner", "title": "Learner"}],
  "countries": [{"name": "Uganda", "curricula": [{"code": "UNEB", "name": "Uganda National Examinations Board"}]},
                {"name": "Kenya", "curricula": [{"code": "KNEC", "name": "Kenya National Examinations Council"}]}],
  "grades": ["Primary 5", "Primary 6", "Primary 7", "Senior 1"],
  "defaultGrade": "Primary 7",
  "subjects": [{"name": "Mathematics", "icon": "grid"}, {"name": "English", "icon": "book"}]
}`

func TestTheSampleWizardBecomesTheLearnersSetup(t *testing.T) {
	s, err := setupFromExport(json.RawMessage(sampleWizard))
	if err != nil {
		t.Fatal(err)
	}
	// The wizard opens on its first country, its default grade and its first subject ticked.
	if s.country != "Uganda" || s.class != "P7" || !slices.Equal(s.subjects, []string{"Mathematics"}) {
		t.Errorf("the sample's choices: %+v", s)
	}
}

func TestTheDesignsGradesAreTheCurriculumsClasses(t *testing.T) {
	for grade, class := range map[string]string{"Primary 7": "P7", "Senior 1": "S1", "Senior 6": "S6", "P4": "P4"} {
		if got := classOf(grade); got != class {
			t.Errorf("%s: want %s, got %s", grade, class, got)
		}
	}
	if _, err := setupFromExport(json.RawMessage(`{"countries": [], "defaultGrade": "Primary 7", "subjects": []}`)); err == nil {
		t.Error("a wizard with no country has nothing to seed")
	}
}
