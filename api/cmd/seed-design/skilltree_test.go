package main

import (
	"encoding/json"
	"testing"
)

// The skill tree sample in the export's shape: a subject's tree with branch topics and their outcomes.
const sampleSkillTreeJSON = `{"progressMap": {"subjects": [
  {"name": "Mathematics", "tree": {
    "root": {"id": "r", "name": "Quadratic Equations"},
    "topics": [
      {"id": "g", "name": "Geometry & Mensuration", "leaves": [
        {"id": "a", "name": "Find the areas of plane shapes", "percent": null, "level": "demonstrating"},
        {"id": "b", "name": "Solve mensuration problems", "percent": null}]},
      {"id": "f", "name": "Fractions & Decimals", "leaves": []}],
    "capstone": {"id": "c", "name": "Quadratic Expressions"}}},
  {"name": "Biology", "tree": {"root": {"id": "r", "name": "Respiration"}, "topics": [], "capstone": {"id": "c", "name": "Cell Structure"}}}
]}}`

func TestSkillTreeOutcomesComeFromTheSampleBranches(t *testing.T) {
	topics, err := skillTreeFromExport(json.RawMessage(sampleSkillTreeJSON))
	if err != nil {
		t.Fatal(err)
	}
	if len(topics) != 1 {
		t.Fatalf("want only the branch with outcomes, got %+v", topics)
	}
	g := topics[0]
	if g.subject != "Mathematics" || g.topic != "Geometry & Mensuration" || len(g.outcomes) != 2 {
		t.Fatalf("the branch: %+v", g)
	}
	if g.outcomes[0] != (skillTreeOutcome{text: "Find the areas of plane shapes", level: "demonstrating"}) || g.outcomes[1].level != "" {
		t.Errorf("the outcomes: %+v", g.outcomes)
	}
	if !g.assessed() {
		t.Error("a branch with a level recorded needs a marked activity")
	}
}

func TestSkillTreeRefusesALevelCBCDoesNotHave(t *testing.T) {
	bad := `{"progressMap": {"subjects": [{"name": "Mathematics", "tree": {"root": {"name": "R"}, "capstone": {"name": "C"},
	  "topics": [{"name": "T", "leaves": [{"name": "O", "level": "excellent"}]}]}}]}}`
	if _, err := skillTreeFromExport(json.RawMessage(bad)); err == nil {
		t.Error("an unknown level must stop the seed")
	}
}
