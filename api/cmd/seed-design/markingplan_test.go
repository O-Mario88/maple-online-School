package main

import (
	"math"
	"slices"
	"strconv"
	"strings"
	"testing"
	"time"
)

func planFixture(t *testing.T) markingSample {
	t.Helper()
	m, err := markingFixture(t, markingExport)
	if err != nil {
		t.Fatal(err)
	}
	if err := m.checkPlan(); err != nil {
		t.Fatal(err)
	}
	return m
}

// The sample's teacher is marking on a day of its own. The plan keeps its distance from that day, so whenever the
// database is seeded the plan starts tomorrow and the practice is due in four days.
func TestTheSamplesPlanIsScheduledFromTheDayItIsSeeded(t *testing.T) {
	m := planFixture(t)
	refs := map[string]string{planVideo: "item:a", planExercise: "exercise:1", planSquad: "squad:2", planTask: "task:3"}
	body, err := m.planBody(refs, "Ronald Ochieng", "Daniel", time.Date(2027, 2, 1, 9, 0, 0, 0, time.UTC))
	if err != nil {
		t.Fatal(err)
	}
	for field, want := range map[string]string{"starts_on": "2027-02-02", "due_on": "2027-02-05", "reassess_on": "2027-02-06", "retention_on": "2027-02-20"} {
		if body[field] != want {
			t.Errorf("%s = %v, want %s", field, body[field], want)
		}
	}
	if got := body["resources"].([]string); !slices.Equal(got, []string{"item:a", "exercise:1", "squad:2", "task:3"}) {
		t.Errorf("what is set, in the sample's order: %v", got)
	}
	if got := body["kinds"].([]string); !slices.Equal(got, []string{"video_lesson", "exercise", "study_squad", "independent_reassessment", "retention_assessment"}) {
		t.Errorf("the kinds: %v", got)
	}
	// The words are about the learner who signs in.
	if got := body["parent_guidance"].(string); !strings.HasPrefix(got, "Please encourage Ronald to") || strings.Contains(got, "Daniel") {
		t.Errorf("the guidance to the parent: %q", got)
	}
	if body["difficulty"] != "Incorrect percentage profit denominator" || body["subtopic"] != "Percentage profit" || body["compulsory"] != true {
		t.Errorf("the gap in the teacher's words: %v", body)
	}
}

// Each thing set has its own day, as the sample's Follow-up list gives them, and stands where its card shows it: the
// video watched, the practice still to do by its deadline.
func TestEachItemOfTheSamplesPlanHasItsDayAndStanding(t *testing.T) {
	m := planFixture(t)
	now := time.Date(2026, 12, 25, 9, 0, 0, 0, time.UTC)
	want := map[string]planStanding{
		planVideo:     {on: "2026-12-26", status: "completed"},
		planExercise:  {on: "2026-12-29", status: "scheduled"},
		planSquad:     {on: "2026-12-28", status: "scheduled"},
		planTask:      {on: "2026-12-30", status: "scheduled"},
		planRetention: {on: "2027-01-13", status: "upcoming"},
	}
	got, err := m.planStandings(now)
	if err != nil {
		t.Fatal(err)
	}
	for kind, w := range want {
		if got[kind] != w {
			t.Errorf("%s stands %+v, want %+v", kind, got[kind], w)
		}
	}
	if len(got) != len(want) {
		t.Errorf("the plan's items: %v", got)
	}
}

// The practice is as long as the sample says it is: Maple gives a question two minutes.
func TestTheSamplesExerciseHasTheQuestionsItsMinutesAllow(t *testing.T) {
	m := planFixture(t)
	r, _ := m.resource(planExercise)
	if len(profitQuestions) != r.Minutes/2 {
		t.Errorf("%s has %d questions for %d minutes", r.Title, len(profitQuestions), r.Minutes)
	}
	for _, q := range profitQuestions {
		if q.kind != "multiple_choice" || len(q.options) != 4 || q.answer < 0 || q.answer > 3 || q.explanation == "" {
			t.Errorf("the question %q", q.prompt)
		}
	}
}

func TestASampleWhosePlanCannotBeScheduledIsRefused(t *testing.T) {
	for name, change := range map[string][2]string{
		"no exercise among the resources": {`"title": "Profit and Loss Exercise", "kind": "Exercise"`, `"title": "Profit and Loss Exercise", "kind": "Assignment"`},
		"no day the teacher marks on":     {`"today": "2026-12-25",`, ``},
		"no words on the working":         {`"comments": ["Use total cost, not sales, as the denominator."]`, `"comments": []`},
		"no success criteria":             {`"criteria": ["Correctly calculate total expenditure.", "Use the appropriate denominator."]`, `"criteria": []`},
	} {
		if strings.Count(markingExport, change[0]) != 1 {
			t.Fatalf("%s: the fixture has no such text", name)
		}
		m, err := markingFixture(t, strings.Replace(markingExport, change[0], change[1], 1))
		if err != nil {
			t.Fatalf("%s: %v", name, err)
		}
		if m.checkPlan() == nil {
			t.Errorf("%s: the plan was accepted", name)
		}
	}
}

// Edwin's own follow-up task (his activity form of 24 December 2026, section 7), with the figures it is marked by.
func TestTheIndependentTaskIsEdwinsAndItsFiguresAreRight(t *testing.T) {
	a := activityPageFixture(t)
	body := a.followUpTaskBody(activityPlace{level: 5, subject: 7, topics: []int64{13}, outcomes: []int64{64, 65}})
	if body["title"] != "Comparing Printing Suppliers" || body["minutes"] != 15 || len(body["tasks"].([]string)) != 5 {
		t.Errorf("the task: %v, %v minutes, %v", body["title"], body["minutes"], body["tasks"])
	}
	var marks int16
	for _, c := range body["rubric"].(map[string]any)["criteria"].([]map[string]any) {
		marks += c["max_marks"].(int16)
	}
	if marks != 10 {
		t.Errorf("the task carries %d marks, want 10", marks)
	}
	const price, setup, eachA, eachB = 2000, 30000, 1000, 1300
	percent := func(copies int, cost int) string {
		return strconv.FormatFloat(math.Round(float64(price*copies-cost)*10000/float64(cost))/100, 'f', -1, 64) + "%"
	}
	notes := body["teacher_notes"].(string)
	for _, figure := range []string{
		"UGX 150,000", "UGX 156,000", "UGX 90,000", "UGX 84,000", percent(120, setup+eachA*120), percent(120, eachB*120),
		"UGX 110,000", "UGX 104,000", "UGX 50,000", "UGX 56,000", percent(80, setup+eachA*80),
	} {
		if !strings.Contains(notes, figure) {
			t.Errorf("the marking guide leaves out %s: %s", figure, notes)
		}
	}
}
