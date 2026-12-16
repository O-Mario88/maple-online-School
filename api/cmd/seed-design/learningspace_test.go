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

const sampleLearnerFeedJSON = `{"posts": [
  {"body": "Quick revision tip", "media": {"kind": "concept", "centre": "Ecosystems", "nodes": [{"label": "Food Chains", "tone": "rose"}],
    "resource": {"name": "Ecosystems: Revision Notes (PDF)"}}, "reactions": 256, "comments": 42, "shares": 37},
  {"body": "Our Robotics Team has qualified!\nProud of our learners.", "media": {"kind": "grid"}, "reactions": 512, "comments": 64, "shares": 88}
], "right": [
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
	if got.featured != "Riverside Secondary School" {
		t.Errorf("the featured school is the one the sample names, not another Riverside: %q", got.featured)
	}
	if len(got.people) != 2 || got.people[0].Name != "Samuel N." || got.people[1].Role != "Teacher" || got.people[1].Avatar.Path != "assets/images/mock/home-teacher-2.png" ||
		got.people[0].Place != "Hillview Secondary" || got.people[1].Place != "Greenfields School" {
		t.Errorf("the people: %+v", got.people)
	}
	if len(got.tags) != 1 || got.tags[0].Tag != "#STEMEducation" || got.tags[0].Posts != 2400 {
		t.Errorf("the tags: %+v", got.tags)
	}
	if len(got.posts) != 2 {
		t.Fatalf("the posts: %+v", got.posts)
	}
	concept, robotics := got.posts[0], got.posts[1]
	if concept.resource != "Ecosystems: Revision Notes (PDF)" || concept.concept == nil || concept.concept.Centre != "Ecosystems" || concept.reactions != 256 || concept.shares != 37 {
		t.Errorf("the concept map post is found by its resource, with its map and counts: %+v", concept)
	}
	if robotics.firstLine != "Our Robotics Team has qualified!" || robotics.concept != nil || robotics.comments != 64 {
		t.Errorf("a post without a resource is found by its first line: %+v", robotics)
	}
}

func TestSchoolsAreMadeInTheirDesignOrderSoKampalaHillIsTheFirst(t *testing.T) {
	got := schoolOrder()
	if len(got) != len(schoolNames) || schoolNames[got[0]] != "Kampala Hill School" {
		t.Errorf("the schools in order: %v", got)
	}
	for i := 1; i < len(got); i++ {
		if got[i-1] >= got[i] {
			t.Errorf("not in the designs' id order: %v", got)
		}
	}
}
