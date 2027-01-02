package classresults

import "testing"

func TestTheStageOfSupportIsWhatTheTeacherIsWaitingFor(t *testing.T) {
	many := func(stages ...string) (out []SupportLearner) {
		for _, s := range stages {
			out = append(out, SupportLearner{Stage: s})
		}
		return out
	}
	const today = "2027-02-27"
	for name, c := range map[string]struct {
		people      []SupportLearner
		due, review string
		want        string
	}{
		"before the day it is due":                   {many(stageFinished, stageInProgress), "2027-02-28", "2027-03-02", stageInProgress},
		"everyone finished early":                    {many(stageFinished, stageFinished), "2027-02-28", "2027-03-02", stageWaiting},
		"due, and some never finished":               {many(stageFinished, stageInProgress), "2027-02-26", "2027-03-02", stageWaiting},
		"no day to finish by":                        {many(stageFinished, stageInProgress), "", "", stageInProgress},
		"some checked and the rest still to be":      {many(stageImproved, stageFinished), "2027-02-26", "2027-03-02", stageWaiting},
		"the check has passed and one never did it":  {many(stageImproved, stageFinished), "2027-02-20", "2027-02-24", stageImproved},
		"everyone checked":                           {many(stageImproved, stageKept), "2027-02-20", "2027-02-24", stageImproved},
		"everyone showed it again":                   {many(stageKept, stageKept), "2027-02-20", "2027-02-24", stageKept},
		"one of many needs the teacher":              {many(stageKept, stageNeedsYou), "2027-02-20", "2027-02-24", stageNeedsYou},
		"the check has passed and nobody was marked": {many(stageFinished), "2027-02-20", "2027-02-24", stageWaiting},
	} {
		if got := stageOf(c.people, c.due, c.review, today); got != c.want {
			t.Errorf("%s: %s, want %s", name, got, c.want)
		}
	}
}

func TestALearnersStageIsReadFromTheirMarkedWorkFirst(t *testing.T) {
	for name, c := range map[string]struct {
		in            studied
		stage, reason string
	}{
		"opened":                       {studied{state: "started"}, stageInProgress, ""},
		"done, not marked":             {studied{state: "attempted"}, stageFinished, ""},
		"cannot open it":               {studied{state: "blocked"}, stageNeedsYou, reasonBlocked},
		"reached it":                   {studied{state: "reassessed", before: "developing", result: "improved", level: "demonstrating"}, stageImproved, ""},
		"better, not there yet":        {studied{state: "reassessed", before: "further_practice", result: "improved", level: "developing"}, stageImproved, ""},
		"no better":                    {studied{state: "reassessed", before: "developing", result: "unchanged", level: "developing"}, stageNeedsYou, reasonMissed},
		"no better after two rounds":   {studied{state: "reassessed", before: "developing", result: "unchanged", level: "developing", talk: true}, stageNeedsYou, reasonTalk},
		"had it and still has":         {studied{state: "reassessed", before: "demonstrating", result: "unchanged", level: "demonstrating"}, stageKept, ""},
		"kept":                         {studied{state: "retained", before: "developing", result: "improved", level: "demonstrating"}, stageKept, ""},
		"had it again, then lost it":   {studied{state: "reassessed", before: "developing", result: "improved", level: "demonstrating", slipped: true}, stageNeedsYou, reasonSlipped},
		"first work, and it shows it":  {studied{state: "reassessed", result: "unknown", level: "demonstrating"}, stageImproved, ""},
		"first work, and it does not ": {studied{state: "reassessed", result: "unknown", level: "developing"}, stageNeedsYou, reasonMissed},
	} {
		if stage, reason := c.in.stage(); stage != c.stage || reason != c.reason {
			t.Errorf("%s: %s %s, want %s %s", name, stage, reason, c.stage, c.reason)
		}
	}
}

// A teacher who sets something new the day the last round was checked waits for the new round, not the old result.
func TestWhatIsSetAfterACheckIsAnotherLine(t *testing.T) {
	line := Support{Subject: "Mathematics", Topic: "Graphs", Purpose: "support", SetOn: "2027-02-27", DueOn: "2027-03-01", ReviewOn: "2027-03-04"}
	dora, liam := SupportLearner{ID: 1, Name: "Dora"}, SupportLearner{ID: 2, Name: "Liam"}
	missed := studied{state: "reassessed", before: "developing", result: "unchanged", level: "developing", by: 7}
	all := gathered{}
	all.add(line, SupportStudy{ID: 1}, dora, missed)
	all.add(line, SupportStudy{ID: 1}, liam, studied{state: "attempted"})
	all.add(line, SupportStudy{ID: 2}, dora, missed)                     // set together, checked by the same work
	all.add(line, SupportStudy{ID: 3}, dora, studied{state: "assigned"}) // set after it
	all.add(line, SupportStudy{ID: 3}, liam, studied{state: "assigned"})
	got := all.settled("2027-02-27")
	if len(got) != 2 {
		t.Fatalf("%d lines: %+v", len(got), got)
	}
	if first := got[0]; first.Stage != stageNeedsYou || len(first.Studies) != 2 || len(first.Learners) != 2 {
		t.Errorf("the checked round reads %+v", first)
	}
	if next := got[1]; next.Stage != stageInProgress || len(next.Studies) != 1 || len(next.Learners) != 2 || next.Finished != 0 {
		t.Errorf("the new round reads %+v", next)
	}
}
