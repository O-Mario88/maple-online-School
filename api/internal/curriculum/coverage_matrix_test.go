package curriculum

import "testing"

func TestCoverageKindsFollowTheSpecification(t *testing.T) {
	cases := map[string]string{
		"textbook": "books", "pdf": "books", "document": "books",
		"notes": "notes", "revision": "notes", "slides": "notes",
		"video": "videos", "assignment": "assignments", "worksheet": "assignments", "mock_exam": "assessments",
		"past_paper": "paper_questions", "exercise": "exercises",
		"activity_integration": "integration", "activity_project": "projects", "activity_practical": "practicals",
		// A library item called a project is not Project Work, and a teacher's guide teaches no learner.
		"project": "", "activity": "", "teacher_guide": "", "other": "",
	}
	for source, want := range cases {
		if got := coverageKind(source); got != want {
			t.Errorf("%s is %q, not %q", source, got, want)
		}
	}
}

func TestACellCountsEachResourceOnceAndJudgesItByItsOutcomes(t *testing.T) {
	topics := []coverageTopic{{ID: 1, SubjectID: 9, Name: "Cells"}}
	outcomes := map[int64][]coverageOutcome{1: {{ID: 11}, {ID: 12}}}
	signals := []coverageSignal{
		// One book reached twice: a reviewed chapter on each outcome, and an unreviewed placement.
		{Topic: 1, Ref: "book", Kind: "books", State: "full", Outcomes: []int64{11}},
		{Topic: 1, Ref: "book", Kind: "books", State: "full", Outcomes: []int64{12}},
		{Topic: 1, Ref: "book", Kind: "books", State: "review", Outcomes: nil},
		// Two videos on one outcome; a partly aligned one on the other.
		{Topic: 1, Ref: "v1", Kind: "videos", State: "full", Outcomes: []int64{11}},
		{Topic: 1, Ref: "v2", Kind: "videos", State: "full", Outcomes: []int64{11}},
		{Topic: 1, Ref: "v3", Kind: "videos", State: "partial", Outcomes: []int64{12}},
		// Notes waiting, a legacy worksheet and a draft exercise.
		{Topic: 1, Ref: "n", Kind: "notes", State: "review", Outcomes: []int64{12}},
		{Topic: 1, Ref: "w", Kind: "assignments", State: "update", Outcomes: []int64{11}},
		{Topic: 1, Ref: "e", Kind: "exercises", State: "draft", Outcomes: []int64{12}},
		// An outcome of another topic is ignored.
		{Topic: 1, Ref: "a", Kind: "integration", State: "full", Outcomes: []int64{99}},
	}
	exemptions := []coverageExemption{{ID: 5, SubjectID: 9, Kind: "practicals", Reason: "None"}}
	got := buildTopics(topics, outcomes, signals, exemptions, map[int64]int64{11: 4})[0]

	want := map[string]struct {
		status           string
		counted, pending int
	}{
		"books": {"available", 1, 0}, "videos": {"partial", 3, 0}, "notes": {"under_review", 0, 1},
		"assignments": {"requires_update", 0, 1}, "exercises": {"draft", 0, 1}, "integration": {"partial", 1, 0},
		"practicals": {"not_applicable", 0, 0}, "projects": {"missing", 0, 0},
	}
	for _, c := range got.Cells {
		w, ok := want[c.Kind]
		if ok && (c.Status != w.status || c.Counted != w.counted || c.Pending != w.pending) {
			t.Errorf("%s: %+v, want %+v", c.Kind, c, w)
		}
	}
	if got.Applicable != 9 || got.Available != 1 {
		t.Errorf("nine kinds apply and one is available: %d %d", got.Applicable, got.Available)
	}
	o11, o12 := got.Outcomes[0], got.Outcomes[1]
	if o11.Resources != 3 || o11.Practice != 0 || o11.Assessments != 0 || o11.LearnersWithEvidence != 4 || !o11.NeedsReview || o11.Missing {
		t.Errorf("the first outcome: %+v", o11)
	}
	if o12.Resources != 2 || !o12.NeedsReview || o12.Missing {
		t.Errorf("the second outcome: %+v", o12)
	}
}

// One assessment is not cover: an outcome is covered once something teaches it, practises it and assesses it (audit A93).
func TestAnOutcomeIsCoveredWhenTaughtPractisedAndAssessed(t *testing.T) {
	topics := []coverageTopic{{ID: 1, SubjectID: 9}}
	outcomes := map[int64][]coverageOutcome{1: {{ID: 11}}}
	on := func(kind string) coverageSignal {
		return coverageSignal{Topic: 1, Ref: kind, Kind: kind, State: "full", Outcomes: []int64{11}}
	}
	covered := func(exempt []coverageExemption, signals ...coverageSignal) bool {
		return buildTopics(topics, outcomes, signals, exempt, nil)[0].Outcomes[0].Covered
	}
	if covered(nil, on("assessments")) || covered(nil, on("books"), on("exercises")) || covered(nil) {
		t.Error("an outcome with something missing is called covered")
	}
	if !covered(nil, on("books"), on("exercises"), on("integration")) {
		t.Error("taught, practised and assessed is covered")
	}
	none := []coverageExemption{{ID: 1, SubjectID: 9, Kind: "exercises"}, {ID: 2, SubjectID: 9, Kind: "paper_questions"}}
	if !covered(none, on("books"), on("integration")) {
		t.Error("practice isn't asked for where no kind of it applies")
	}
}

func TestATopicWithoutOutcomesNeedsOneFullyAlignedResource(t *testing.T) {
	topics := []coverageTopic{{ID: 1, SubjectID: 9}}
	full := buildTopics(topics, nil, []coverageSignal{{Topic: 1, Ref: "b", Kind: "books", State: "full"}}, nil, nil)[0]
	partial := buildTopics(topics, nil, []coverageSignal{{Topic: 1, Ref: "b", Kind: "books", State: "partial"}}, nil, nil)[0]
	if full.Cells[0].Status != "available" || partial.Cells[0].Status != "partial" {
		t.Errorf("full %s, partial %s", full.Cells[0].Status, partial.Cells[0].Status)
	}
}
