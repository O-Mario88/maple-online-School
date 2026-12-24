package activities

import "testing"

// The working a teacher marks is the learner's answers line by line: blank lines left out, each line trimmed, and
// the lines of each task's answer counted on their own.
func TestWorkingLinesSplitsAnswersIntoTheLinesATeacherMarks(t *testing.T) {
	plain := WorkingLines(nil, "  Shares by size. \n\n600 ÷ 40 = 15\n")
	if len(plain) != 2 || plain[0].Part != "response" || plain[0].Line != 0 || plain[0].Text != "Shares by size." || plain[0].Task != nil ||
		plain[1].Line != 1 || plain[1].Text != "600 ÷ 40 = 15" {
		t.Errorf("plain-text work = %+v", plain)
	}
	if got := WorkingLines(nil, "  \n "); len(got) != 0 {
		t.Errorf("an empty answer has lines: %+v", got)
	}

	steps := WorkingLines(&Work{Solve: WorkSolve{Answers: []string{"4 bags\n3 bags", "", "Maize: 15%\nBeans: 15.38%"}}}, "ignored once the work is in steps")
	if len(steps) != 4 {
		t.Fatalf("step-by-step work = %+v", steps)
	}
	if l := steps[1]; l.Part != "solve.0" || l.Line != 1 || l.Task == nil || *l.Task != 0 || l.Text != "3 bags" {
		t.Errorf("the second line of the first answer = %+v", l)
	}
	if l := steps[2]; l.Part != "solve.2" || l.Line != 0 || *l.Task != 2 || l.Text != "Maize: 15%" {
		t.Errorf("the first line of the third answer = %+v", l)
	}
	for _, l := range steps {
		if l.Highlighted || l.Mark != nil || l.Comments == nil || len(l.Comments) != 0 {
			t.Errorf("a line starts unmarked with an empty list of comments: %+v", l)
		}
	}
}
