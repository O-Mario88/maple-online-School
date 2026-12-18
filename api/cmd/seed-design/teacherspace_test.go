package main

import (
	"encoding/json"
	"testing"
)

func TestTheTeacherSpaceSampleGivesItsFigures(t *testing.T) {
	raw := json.RawMessage(`{"teacherSpace": {
		"strip": {"items": [{"title": "O-Level English", "sub": "32 learners"}, {"title": "O-Level Mathematics", "sub": "30 learners"}]},
		"posts": [
			{"title": "Why do plants need sunlight to grow?", "reactions": 36, "comments": 24, "shares": 0},
			{"title": "Teaching Idea: Making Fractions Fun 🍊", "reactions": 128, "comments": 18, "shares": 42}],
		"right": [
			{"kind": "jobs"},
			{"kind": "insights", "stats": [
				{"value": "48", "label": "My Learners"}, {"value": "12", "label": "Active Questions"},
				{"value": "5", "label": "Projects"}, {"value": "92%", "label": "Participation"}]}]}}`)
	got, err := teacherSpaceFromExport(raw)
	if err != nil {
		t.Fatal(err)
	}
	if len(got.classSizes) != 2 || got.classSizes[0] != 32 || got.classSizes[1] != 30 {
		t.Errorf("class sizes: %v", got.classSizes)
	}
	if got.learners != 48 || got.questions != 12 || got.projects != 5 || got.participation != 92 {
		t.Errorf("tiles: %+v", got)
	}
	if len(got.posts) != 2 || got.posts[1].title != "Teaching Idea: Making Fractions Fun 🍊" || got.posts[1].shares != 42 || got.posts[0].likes != 36 {
		t.Errorf("posts: %+v", got.posts)
	}
}

func TestEnrolmentsFillEachClassAndBringInOnlyTheNewLearnersNeeded(t *testing.T) {
	members := [][]int64{{1, 2}, {3}}
	// Two of the teacher's own learners (4, 5) and three new to her (10, 11, 12); one new learner is wanted.
	adds := planEnrolments([]int{4, 3}, members, []int64{4, 5}, []int64{10, 11, 12}, 1)
	if len(adds[0]) != 2 || len(adds[1]) != 2 {
		t.Fatalf("each class is filled to its size: %v", adds)
	}
	seen := map[int64]int{}
	for i, add := range adds {
		for _, id := range add {
			seen[id]++
			for _, m := range members[i] {
				if m == id {
					t.Errorf("learner %d is already in class %d", id, i)
				}
			}
		}
	}
	if seen[10] == 0 || seen[11] != 0 || seen[12] != 0 {
		t.Errorf("only one new learner comes in: %v", adds)
	}
	if again := planEnrolments([]int{2, 1}, members, []int64{4, 5}, []int64{10}, 0); len(again[0])+len(again[1]) != 0 {
		t.Errorf("full classes take no one: %v", again)
	}
}

func TestAnswersAreSpreadWithinWhatEachQuestionCanTake(t *testing.T) {
	caps := []int{10, 20, 5}
	got := spreadAnswers(25, caps)
	total := 0
	for i, n := range got {
		if n < 0 || n > caps[i] {
			t.Errorf("question %d takes %d", i, n)
		}
		total += n
	}
	if total != 25 {
		t.Errorf("all 25 answers are placed: %v", got)
	}
	if got[1] <= got[2] {
		t.Errorf("a question asked of more learners has more answers: %v", got)
	}
	if over := spreadAnswers(50, []int{10, 20}); over[0] != 10 || over[1] != 20 {
		t.Errorf("no more than each can take: %v", over)
	}
}

func TestParticipationNeedsTheFewestAnswersThatRoundToTheDesignsFigure(t *testing.T) {
	need := answersForParticipation(92, 440)
	if pct := roundPercent(need, 440); pct != 92 {
		t.Errorf("%d answers of 440 make %d%%", need, pct)
	}
	if roundPercent(need-1, 440) == 92 {
		t.Errorf("%d is not the fewest answers that make 92%%", need)
	}
}
