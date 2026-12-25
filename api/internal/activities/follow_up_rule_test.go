package activities

import (
	"slices"
	"testing"
)

func ruleKeys(reasons []CandidateReason) []string {
	out := []string{}
	for _, r := range reasons {
		out = append(out, r.Rule)
	}
	return out
}

func TestALearnerIsProposedOnlyWhereTheirMarkedWorkMeetsTheTeachersRule(t *testing.T) {
	below := int16(60)
	all := append([]string{}, followUpRules...)
	low := func(part string) []markedCriterion {
		return []markedCriterion{{Name: "Costs", Part: part, Level: "further_practice"}, {Name: "Other", Level: "demonstrating"}}
	}
	cases := []struct {
		name string
		rule FollowUpRule
		work markedWork
		want []string
	}{
		{"below the threshold", FollowUpRule{Below: &below}, markedWork{Score: 11, Max: 20}, []string{"below"}},
		{"exactly on the threshold", FollowUpRule{Below: &below}, markedWork{Score: 12, Max: 20}, nil},
		{"levels alone have no percentage", FollowUpRule{Below: &below}, markedWork{Score: -1, Max: 20}, nil},
		{"work out of nothing has no percentage", FollowUpRule{Below: &below}, markedWork{Score: 0, Max: 0}, nil},
		{"difficulty understanding", FollowUpRule{Rules: all}, markedWork{Criteria: low("understand")}, []string{"understanding"}},
		{"an unsuitable plan", FollowUpRule{Rules: all}, markedWork{Criteria: low("plan")}, []string{"strategy"}},
		{"difficulty calculating", FollowUpRule{Rules: all}, markedWork{Criteria: low("solve")}, []string{"calculation"}},
		{"little reflection", FollowUpRule{Rules: all}, markedWork{Criteria: low("reflect")}, []string{"reflection"}},
		{"a criterion on the whole work names no step", FollowUpRule{Rules: all}, markedWork{Criteria: low("")}, nil},
		{"difficulty with the second part", FollowUpRule{Rules: all}, markedWork{Criteria: []markedCriterion{{Name: "Changed costs", SecondPart: true, Level: "further_practice"}}}, []string{"part2"}},
		{"weak work done alone", FollowUpRule{Rules: all}, markedWork{Support: "independent", Criteria: low("")}, []string{"independent"}},
		{"weak work with unknown support is not called weak alone", FollowUpRule{Rules: all}, markedWork{Support: "unknown", Criteria: low("")}, nil},
		{"the same outcome low twice", FollowUpRule{Rules: all}, markedWork{Outcomes: []outcomeRecord{{Name: "Profit", Low: 2}}}, []string{"repeated"}},
		{"low once is not repeated", FollowUpRule{Rules: all}, markedWork{Outcomes: []outcomeRecord{{Name: "Profit", Low: 1}}}, nil},
		{"every level reached", FollowUpRule{Rules: all}, markedWork{Criteria: []markedCriterion{{Level: "demonstrating"}, {Level: "demonstrating"}}}, []string{"proficient"}},
		{"nothing assessed is not proficiency", FollowUpRule{Rules: all}, markedWork{}, nil},
		{"a rule the teacher left out proposes nobody", FollowUpRule{Rules: []string{"reflection"}}, markedWork{Criteria: low("solve")}, nil},
		{"a follow-up done well is checked again", FollowUpRule{Retention: true}, markedWork{DoneWell: true}, []string{"retention"}},
		{"and not where the teacher asked for no check", FollowUpRule{}, markedWork{DoneWell: true}, nil},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			c.rule.Receivers = ReceiversPerformance
			if got := ruleKeys(proposed(c.rule, c.work)); !slices.Equal(got, append([]string{}, c.want...)) {
				t.Errorf("reasons = %v, want %v", got, c.want)
			}
		})
	}
}

func TestMaplesOwnRecommendationReadsAllTheLearnersAssessedWork(t *testing.T) {
	rule := FollowUpRule{Receivers: ReceiversRecommended, Rules: []string{"reflection"}}
	cases := []struct {
		name string
		out  outcomeRecord
		want []string
	}{
		{"the newest level is low", outcomeRecord{Name: "Profit", Latest: "further_practice", Low: 1}, []string{"latest"}},
		{"low again and again", outcomeRecord{Name: "Profit", Latest: "further_practice", Low: 3}, []string{"repeated"}},
		{"fewer than half of the tasks done alone went well", outcomeRecord{Name: "Profit", Latest: "developing", Won: 1, Alone: 3}, []string{"independent"}},
		{"one task done alone says too little", outcomeRecord{Name: "Profit", Latest: "developing", Won: 0, Alone: 1}, nil},
		{"doing well", outcomeRecord{Name: "Profit", Latest: "demonstrating", Low: 1, Won: 2, Alone: 2}, nil},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			if got := ruleKeys(proposed(rule, markedWork{Outcomes: []outcomeRecord{c.out}})); !slices.Equal(got, append([]string{}, c.want...)) {
				t.Errorf("reasons = %v, want %v", got, c.want)
			}
		})
	}
	if got := proposed(FollowUpRule{Receivers: ReceiversManual, Rules: followUpRules}, markedWork{Outcomes: []outcomeRecord{{Low: 3}}}); len(got) != 0 {
		t.Errorf("a teacher who picks the learners is proposed nobody, got %v", got)
	}
}

func TestADifficultyMostOfTheClassSharesIsPutToTheTeacherAsTeaching(t *testing.T) {
	class := func(low, of int) []markedWork {
		out := []markedWork{}
		for i := range of {
			level := "developing"
			if i < low {
				level = "further_practice"
			}
			out = append(out, markedWork{Criteria: []markedCriterion{{ID: 7, Name: "Percentage profit", Level: level}}})
		}
		return out
	}
	if got := sharedDifficulties(class(3, 6)); len(got) != 1 || got[0].Criterion != "Percentage profit" || got[0].Learners != 3 || got[0].Of != 6 {
		t.Errorf("half of six = %v", got)
	}
	if got := sharedDifficulties(class(2, 6)); len(got) != 0 {
		t.Errorf("a third of six = %v", got)
	}
	if got := sharedDifficulties(class(4, 4)); len(got) != 0 {
		t.Errorf("four pieces of work are too few to speak of a class: %v", got)
	}
}

func TestAFollowUpRuleIsRefusedWhereItSaysTooLittle(t *testing.T) {
	task, zero := int64(9), int16(0)
	good := FollowUpRule{On: true, TaskID: &task, Purpose: "reassessment", Category: "independent", Receivers: ReceiversPerformance, Rules: []string{"calculation", "calculation"}}
	out, err := checkFollowUpRule(&good, KindIntegration, false, true)
	if err != nil || !slices.Equal(out.Rules, []string{"calculation"}) {
		t.Fatalf("a whole rule = %+v %v", out, err)
	}
	for name, change := range map[string]func(*FollowUpRule){
		"no task":                  func(r *FollowUpRule) { r.TaskID = nil },
		"an unknown purpose":       func(r *FollowUpRule) { r.Purpose = "punishment" },
		"an unknown category":      func(r *FollowUpRule) { r.Category = "other" },
		"unknown receivers":        func(r *FollowUpRule) { r.Receivers = "everyone" },
		"an unknown rule":          func(r *FollowUpRule) { r.Rules = []string{"typing_speed"} },
		"a threshold of nothing":   func(r *FollowUpRule) { r.Below = &zero },
		"performance with no rule": func(r *FollowUpRule) { r.Rules = nil },
	} {
		wrong := good
		change(&wrong)
		if _, err := checkFollowUpRule(&wrong, KindIntegration, false, true); err == nil {
			t.Errorf("%s is accepted", name)
		}
	}
	unfinished := FollowUpRule{On: true}
	if _, err := checkFollowUpRule(&unfinished, KindIntegration, false, false); err != nil {
		t.Errorf("a draft keeps a rule still being written: %v", err)
	}
	if _, err := checkFollowUpRule(&good, KindProject, false, true); err == nil {
		t.Error("a project takes a follow-up rule")
	}
	if _, err := checkFollowUpRule(&good, KindIntegration, true, true); err == nil {
		t.Error("a follow-up task takes a follow-up rule of its own")
	}
}
