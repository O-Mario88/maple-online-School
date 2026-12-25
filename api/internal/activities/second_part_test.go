package activities

import (
	"strings"
	"testing"

	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// withSecondPart is the water activity with a second part and, last, a criterion that assesses it.
func withSecondPart() ActivityInput {
	in := waterActivity()
	last := criterion("Changed condition")
	last.SecondPart = true
	in.Rubric.Criteria = append(in.Rubric.Criteria, last)
	in.SecondPart = &SecondPartInput{Prompt: "  The borehole now gives 400 litres. What changes?  ", TeacherNotes: "  10 litres each.  "}
	return in
}

func TestCheckActivityHoldsASecondPartToItsRules(t *testing.T) {
	out, err := CheckActivity(withSecondPart())
	if err != nil {
		t.Fatal(err)
	}
	if out.SecondPart.Prompt != "The borehole now gives 400 litres. What changes?" || out.SecondPart.TeacherNotes != "10 litres each." {
		t.Errorf("the second part is not cleaned: %+v", out.SecondPart)
	}
	if prompt, notes := secondPartText(out); prompt != out.SecondPart.Prompt || notes != out.SecondPart.TeacherNotes {
		t.Errorf("the stored second part = %q, %q", prompt, notes)
	}
	if prompt, notes := secondPartText(waterActivity()); prompt != "" || notes != "" {
		t.Errorf("an activity without a second part stores %q, %q", prompt, notes)
	}

	cases := map[string]func(*ActivityInput){
		"A criterion is marked for a second part the activity doesn't have": func(in *ActivityInput) { in.SecondPart = nil },
		"Say what the second part asks.":                                    func(in *ActivityInput) { in.SecondPart.Prompt = "   " },
		"Keep what the second part asks under 2000 characters.":             func(in *ActivityInput) { in.SecondPart.Prompt = strings.Repeat("a", maxSecondPart+1) },
		"Keep the notes on the second part under 2000 characters.":          func(in *ActivityInput) { in.SecondPart.TeacherNotes = strings.Repeat("a", maxSecondPart+1) },
		"Mark at least one criterion as assessing the second part.": func(in *ActivityInput) {
			in.Rubric.Criteria = in.Rubric.Criteria[:2]
		},
		"Keep at least one criterion for the first answer.": func(in *ActivityInput) {
			for i := range in.Rubric.Criteria {
				in.Rubric.Criteria[i].SecondPart = true
			}
		},
	}
	for want, change := range cases {
		in := withSecondPart()
		change(&in)
		if msg := badMessage(t, refusal(CheckActivity(in))); !strings.HasPrefix(msg, want) {
			t.Errorf("got %q, want %q", msg, want)
		}
	}

	project := gardenProject()
	project.SecondPart = &SecondPartInput{Prompt: "A late change."}
	if msg := badMessage(t, refusal(CheckActivity(project))); msg != "Only an Activity of Integration or a practical has a second part." {
		t.Errorf("a project with a second part: %q", msg)
	}
}

// A learner's page never carries the teacher's notes, and carries the second part and the criteria that assess it
// only once their first answer has been handed in.
func TestForLearnerKeepsTheSecondPartUntilTheFirstAnswerIsHandedIn(t *testing.T) {
	a := Activity{TeacherNotes: "The key", SecondPart: &SecondPart{Prompt: "What changes?", TeacherNotes: "The second key"},
		Rubric: Rubric{Criteria: []Criterion{{ID: 1, Name: "Method"}, {ID: 2, Name: "Changed condition", SecondPart: true}}}}

	before := forLearner(a, false)
	if before.TeacherNotes != "" || before.SecondPart != nil || len(before.Rubric.Criteria) != 1 || before.Rubric.Criteria[0].ID != 1 {
		t.Errorf("before the first hand-in a learner reads %+v", before)
	}
	after := forLearner(a, true)
	if after.TeacherNotes != "" || after.SecondPart == nil || after.SecondPart.Prompt != "What changes?" || after.SecondPart.TeacherNotes != "" || len(after.Rubric.Criteria) != 2 {
		t.Errorf("after the first hand-in a learner reads %+v, second part %+v", after, after.SecondPart)
	}
	if a.TeacherNotes != "The key" || a.SecondPart.TeacherNotes != "The second key" || len(a.Rubric.Criteria) != 2 {
		t.Errorf("the activity itself was changed: %+v", a)
	}
	plain := forLearner(Activity{TeacherNotes: "The key", Rubric: Rubric{Criteria: []Criterion{{ID: 1}}}}, false)
	if plain.TeacherNotes != "" || plain.SecondPart != nil || len(plain.Rubric.Criteria) != 1 {
		t.Errorf("an activity without a second part reads %+v", plain)
	}
}

func TestSecondPartOpen(t *testing.T) {
	with := Activity{SecondPart: &SecondPart{Prompt: "What changes?"}}
	handedIn := pgtype.Timestamptz{Valid: true}
	cases := []struct {
		name     string
		activity Activity
		work     dbgen.ActivityAttempt
		want     string // "" open, "not found", or the start of the refusal
	}{
		{"an activity without a second part", Activity{}, dbgen.ActivityAttempt{Status: "submitted", Submissions: 1}, "not found"},
		{"a draft", with, dbgen.ActivityAttempt{Status: "in_progress"}, "not found"},
		{"handed in once", with, dbgen.ActivityAttempt{Status: "submitted", Submissions: 1}, ""},
		{"returned for improvement", with, dbgen.ActivityAttempt{Status: "returned", Submissions: 1}, ""},
		{"the second part handed in", with, dbgen.ActivityAttempt{Status: "submitted", Submissions: 1, SecondSubmittedAt: handedIn}, "You've handed in the second part"},
		{"assessed", with, dbgen.ActivityAttempt{Status: "assessed", Submissions: 1}, "Your teacher has assessed this work"},
	}
	for _, c := range cases {
		err := secondPartOpen(c.activity, c.work)
		switch {
		case c.want == "" && err != nil:
			t.Errorf("%s: %v, want open", c.name, err)
		case c.want == "not found" && err != errNotFound:
			t.Errorf("%s: %v, want not found", c.name, err)
		case c.want != "" && c.want != "not found" && !strings.HasPrefix(badMessage(t, err), c.want):
			t.Errorf("%s: %v, want %q", c.name, err, c.want)
		}
	}
}
