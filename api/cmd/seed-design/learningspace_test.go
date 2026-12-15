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

const sampleLearnerFeedJSON = `{"right": [
  {"kind": "school", "school": {"name": "Riverside Secondary School", "featured": true}},
  {"kind": "people", "people": [{"name": "Samuel N.", "role": "Learner", "place": "Hillview Secondary", "avatar": {"$asset": "assets/images/mock/pp-samuel.png"}},
    {"name": "Ms. Wanjiku M.", "role": "Teacher", "place": "Greenfields School", "avatar": {"$asset": "assets/images/mock/home-teacher-2.png"}}]},
  {"kind": "trending", "tags": [{"tag": "#STEMEducation", "posts": 2400}]}
]}`

func TestTheNetworkHomeSampleGivesTheFeaturedSchoolPeopleAndTags(t *testing.T) {
	got, err := networkHomeFromExport(json.RawMessage(sampleLearnerFeedJSON))
	if err != nil {
		t.Fatal(err)
	}
	if got.featured != "riverside" {
		t.Errorf("the featured school is the listed one its name starts with: %q", got.featured)
	}
	if len(got.people) != 2 || got.people[0].Name != "Samuel N." || got.people[1].Role != "Teacher" || got.people[1].Avatar.Path != "assets/images/mock/home-teacher-2.png" {
		t.Errorf("the people: %+v", got.people)
	}
	if len(got.tags) != 1 || got.tags[0].Tag != "#STEMEducation" || got.tags[0].Posts != 2400 {
		t.Errorf("the tags: %+v", got.tags)
	}
}
