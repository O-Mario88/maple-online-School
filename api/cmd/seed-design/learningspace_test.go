package main

import (
	"encoding/json"
	"testing"
)

const sampleNetworkHomeJSON = `{
  "openQuestions": 6, "questionsForMe": 3,
  "classmates": {"faces": [{"$asset": "assets/images/mock/class-face-1.jpg"}, {"$asset": "assets/images/mock/class-face-2.jpg"}], "more": 28},
  "feed": [{"kind": "question", "id": "q-plants", "answered": 32}, {"kind": "project", "id": "p-environment"}]
}`

func TestTheLearningSpaceSampleGivesTheFacesAnswersAndOpenQuestions(t *testing.T) {
	got, err := learningSpaceFromExport(json.RawMessage(sampleNetworkHomeJSON))
	if err != nil {
		t.Fatal(err)
	}
	if len(got.faces) != 2 || got.faces[0] != "assets/images/mock/class-face-1.jpg" {
		t.Errorf("the class card's faces: %v", got.faces)
	}
	if got.answered != 32 || got.open != 6 || got.forMe != 3 {
		t.Errorf("the plants question's answers and the open questions: %+v", got)
	}
	if teacher, learner := got.extraQuestions(1, 1); teacher != 2 || learner != 2 {
		t.Errorf("with one open from a teacher and one from a learner, two more of each: %d %d", teacher, learner)
	}
	if teacher, learner := got.extraQuestions(3, 3); teacher != 0 || learner != 0 {
		t.Errorf("nothing more when the counts are met: %d %d", teacher, learner)
	}
}
