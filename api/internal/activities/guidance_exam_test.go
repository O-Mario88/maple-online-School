package activities

import "testing"

// Under exam conditions the learner gets no prompts, no strategies to choose from and no checklist, whatever the teacher
// wrote for the steps (acceptance audit A39). The steps that need an answer still do.
func TestExamConditionsCarryNoHints(t *testing.T) {
	detail := &GuidanceDetail{Strategies: []string{"diagram"}, Checks: []string{"units"}, TaskPrompts: []string{"Include transport."}, ExplainStrategy: true,
		Steps: map[string]GuidanceStepDetail{"understand": {Prompts: []string{"Which costs matter?"}, Required: true}}}
	for name, d := range map[string]*GuidanceDetail{"no detail": nil, "with detail": detail} {
		g := Guidance{Mode: ModeExam, Steps: []GuidanceStep{{Key: "understand", Prompt: "Which costs matter?"}, {Key: "solve"}}}
		g.fill(d)
		if len(g.Strategies)+len(g.Checks)+len(g.TaskPrompts) != 0 || g.ExplainStrategy || g.Strategies == nil {
			t.Errorf("%s: hints left on: %+v", name, g)
		}
		if s := g.Steps[0]; s.Prompt != "" || len(s.Prompts) != 0 || !s.Required {
			t.Errorf("%s: the step = %+v", name, s)
		}
	}
}
