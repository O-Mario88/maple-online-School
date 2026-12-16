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

// The design learner's plan: his class and the subjects he studies (learner.learnerPlan).
const samplePlanLearner = `{"level": "Senior 3 · Uganda NCDC", "subjects": [{"name": "Mathematics"}, {"name": "Physics"}, {"name": "English"}]}`

func TestTheDesignLearnersSetupIsTheClassAndSubjectsHisPagesShow(t *testing.T) {
	s, err := setupFromExport(json.RawMessage(sampleWizard), json.RawMessage(samplePlanLearner))
	if err != nil {
		t.Fatal(err)
	}
	// The wizard's first country; the class and subjects every learner design shows him in (Senior 3), not the
	// class the wizard opens on for someone new.
	if s.country != "Uganda" || s.class != "S3" || !slices.Equal(s.subjects, []string{"Mathematics", "Physics", "English"}) {
		t.Errorf("the design learner's set-up: %+v", s)
	}
}

func TestTheDesignsGradesAreTheCurriculumsClasses(t *testing.T) {
	for grade, class := range map[string]string{"Primary 7": "P7", "Senior 1": "S1", "Senior 6": "S6", "P4": "P4"} {
		if got := classOf(grade); got != class {
			t.Errorf("%s: want %s, got %s", grade, class, got)
		}
	}
	if _, err := setupFromExport(json.RawMessage(`{"countries": [], "defaultGrade": "Primary 7", "subjects": []}`), json.RawMessage(samplePlanLearner)); err == nil {
		t.Error("a wizard with no country has nothing to seed")
	}
	if _, err := setupFromExport(json.RawMessage(sampleWizard), json.RawMessage(`{"level": "", "subjects": []}`)); err == nil {
		t.Error("a plan with no class has nothing to seed")
	}
}
