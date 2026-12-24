package activities

import (
	"testing"
	"time"
)

func on(day string) *string { return &day }

// A plan's days come in order: the study, then the unseen task once the learner has studied, then the retention
// review; and a plan needs something to do and a way to know it worked.
func TestCheckPlanHoldsThePlansDaysInOrder(t *testing.T) {
	handedIn := time.Date(2026, 12, 24, 9, 0, 0, 0, schoolTime)
	today := time.Date(2026, 12, 25, 0, 0, 0, 0, time.UTC)
	good := PlanInput{Resources: []string{"item:8f4e1c1e-0000-4000-8000-000000000001", "task:19"}, SuccessCriteria: []string{"Uses the right denominator."},
		StartsOn: on("2026-12-26"), DueOn: on("2026-12-29"), ReassessOn: on("2026-12-30"), RetentionOn: on("2027-01-13")}
	for name, tc := range map[string]struct {
		change func(*PlanInput)
		ok     bool
	}{
		"the design's own plan":                     {func(*PlanInput) {}, true},
		"study only, with no reassessment day":      {func(p *PlanInput) { p.Resources = p.Resources[:1]; p.ReassessOn = nil }, true},
		"the reassessment on the deadline itself":   {func(p *PlanInput) { p.ReassessOn = on("2026-12-29") }, true},
		"nothing to do":                             {func(p *PlanInput) { p.Resources = nil }, false},
		"no success criterion":                      {func(p *PlanInput) { p.SuccessCriteria = []string{" "} }, false},
		"a start that has passed":                   {func(p *PlanInput) { p.StartsOn = on("2026-12-24") }, false},
		"a deadline before the start":               {func(p *PlanInput) { p.DueOn = on("2026-12-25") }, false},
		"a task with no day":                        {func(p *PlanInput) { p.ReassessOn = nil }, false},
		"a reassessment day with no task":           {func(p *PlanInput) { p.Resources = p.Resources[:1] }, false},
		"a reassessment before the study is due":    {func(p *PlanInput) { p.ReassessOn = on("2026-12-28") }, false},
		"a retention review before the plan's end":  {func(p *PlanInput) { p.RetentionOn = on("2026-12-30") }, false},
		"two independent tasks":                     {func(p *PlanInput) { p.Resources = append(p.Resources, "task:20") }, false},
		"a resource named twice":                    {func(p *PlanInput) { p.Resources = append(p.Resources, p.Resources[0]) }, false},
		"a resource of no kind the server offers":   {func(p *PlanInput) { p.Resources = []string{"video:3"} }, false},
		"a day that is not a day":                   {func(p *PlanInput) { p.DueOn = on("29/12/2026") }, false},
		"a follow-up type the design does not list": {func(p *PlanInput) { p.Kinds = []string{"detention"} }, false},
	} {
		in := good
		in.Resources = append([]string{}, good.Resources...)
		tc.change(&in)
		clean, days, err := CheckPlanDraft(in)
		if err == nil {
			err = CheckPlan(clean, days, handedIn, today)
		}
		if (err == nil) != tc.ok {
			t.Errorf("%s: err = %v, want ok = %v", name, err, tc.ok)
		}
	}
}

// A draft may be unfinished: no days, no resources, no criteria.
func TestCheckPlanDraftTakesAnUnfinishedPlan(t *testing.T) {
	clean, _, err := CheckPlanDraft(PlanInput{Difficulty: "  Wrong denominator  "})
	if err != nil || clean.Difficulty != "Wrong denominator" || clean.Priority != "normal" {
		t.Errorf("an unfinished draft: %+v, %v", clean, err)
	}
}

// Where an item stands is read from the records: a window that closed with nothing handed in is overdue, never failed.
func TestPlanItemStatusesReadTheRecords(t *testing.T) {
	for _, tc := range []struct {
		got, want string
	}{
		{studyItemStatus("active", "assigned", false), itemScheduled},
		{studyItemStatus("active", "assigned", true), itemOverdue},
		{studyItemStatus("active", "started", true), itemInProgress},
		// The learner says they finished it. A lesson, a book or a squad's session is never handed in, so there is
		// nothing left for the teacher to mark and nothing that could keep the plan standing.
		{studyItemStatus("active", "awaiting_marking", false), itemCompleted},
		{studyItemStatus("active", "awaiting_marking", true), itemCompleted},
		{studyItemStatus("active", "retained", false), itemCompleted},
		{studyItemStatus("withdrawn", "started", false), itemCancelled},
		{taskItemStatus("scheduled", false, false, ""), itemScheduled},
		{taskItemStatus("scheduled", true, false, ""), itemScheduled},
		{taskItemStatus("scheduled", true, false, "in_progress"), itemInProgress},
		{taskItemStatus("scheduled", true, true, ""), itemOverdue},
		{taskItemStatus("completed", true, false, "submitted"), itemSubmitted},
		{taskItemStatus("completed_late", true, true, "assessed"), itemAssessed},
		{taskItemStatus("cancelled", true, true, ""), itemCancelled},
	} {
		if tc.got != tc.want {
			t.Errorf("got %s, want %s", tc.got, tc.want)
		}
	}
}

// A plan stands while study or a task is still to be done; the retention review is only a day on the plan.
func TestAPlanStandsWhileSomethingIsLeftToDo(t *testing.T) {
	item := func(ref, status string) PlanItem { return PlanItem{Ref: ref, Status: status} }
	for _, tc := range []struct {
		name  string
		items []PlanItem
		want  bool
	}{
		{"nothing set", nil, false},
		{"all done or called off", []PlanItem{item("item:a", itemCompleted), item("task:1", itemAssessed), item("squad:2", itemCancelled)}, false},
		{"only the retention day", []PlanItem{item("item:a", itemCancelled), item(retentionRef, itemUpcoming)}, false},
		{"a book to read", []PlanItem{item("item:a", itemScheduled), item("task:1", itemAssessed)}, true},
		{"a task under way", []PlanItem{item("task:1", itemInProgress)}, true},
		{"a task handed in and not yet marked", []PlanItem{item("task:1", itemSubmitted)}, true},
		{"study past its day", []PlanItem{item("item:a", itemOverdue)}, true},
	} {
		if got := leftToDo(tc.items); got != tc.want {
			t.Errorf("%s: left to do = %v, want %v", tc.name, got, tc.want)
		}
	}
}

// An exercise says how long its questions take, and a squad's session how long one lasts, as Edwin's marking
// workspace lists them: five questions in ten minutes and half an hour together.
func TestAResourceIsSetForTheTimeItTakes(t *testing.T) {
	for _, tc := range []struct {
		name string
		got  *int32
		want int32
	}{
		{"five questions", exerciseMinutes(5), 10},
		{"no question counted", exerciseMinutes(0), planStudyMinutes},
		{"very many questions", exerciseMinutes(1000), maxStudyMinutes},
		{"a video of 7:40", studyMinutes(460), 8},
		{"a book with no length", studyMinutes(0), planStudyMinutes},
	} {
		if tc.got == nil || *tc.got != tc.want {
			t.Errorf("%s: minutes = %v, want %d", tc.name, tc.got, tc.want)
		}
	}
}
