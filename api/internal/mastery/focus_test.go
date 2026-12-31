package mastery

import "testing"

// Audit A09: after 15 out of 20 and 9 out of 10 the learner's profile still read as if nothing had been marked, and
// their subject as one needing support, because neither topic had a mastery score yet.
func TestTheLearnersProfileRestsOnMarkedWorkBeforeThereIsAScore(t *testing.T) {
	pct := func(v float64) *float64 { return &v }
	topic := func(id, status string, score, soFar *float64) skillState {
		return skillState{Skill: SkillPayload{SkillID: id, TopicID: id, SubjectKey: "subject-2", SubjectName: "Mathematics"}, Status: status, Score: score, SoFar: soFar}
	}
	states := []skillState{
		topic("71", "not_yet_assessed", nil, nil),
		topic("72", "developing", pct(0), pct(75)),
		topic("82", "mastery_evidence_incomplete", nil, pct(90)),
		{Skill: SkillPayload{SkillID: "9", SubjectKey: "subject-5"}, Status: "developing", Score: pct(10)},
	}

	focus, assessed, total := focusSkill(states, "subject-2")
	if focus.Skill.TopicID != "72" || *focus.shown() != 75 || assessed != 2 || total != 3 {
		t.Errorf("focus = %s, %d of %d topics", focus.Skill.TopicID, assessed, total)
	}
	if strong, support := subjectStanding(states[:3]); len(strong) != 1 || len(support) != 0 {
		t.Errorf("going well %v, needing support %v", strong, support)
	}
	if focus, assessed, _ := focusSkill(states[:1], "subject-2"); focus.shown() != nil || assessed != 0 {
		t.Errorf("a topic with nothing marked shows %v", focus.shown())
	}
	// A score of its own stands over the marks.
	if got := topic("1", "developing", pct(40), pct(75)); *got.shown() != 40 {
		t.Errorf("shown = %v", *got.shown())
	}
}
