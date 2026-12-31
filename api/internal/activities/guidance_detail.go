package activities

import (
	"context"
	"encoding/json"
	"fmt"
	"slices"
	"strings"

	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

const maxStepPrompts = 6

// GuidanceStepDetail is one step as the teacher's activity form writes it. Photos lets the learner show the step on
// a photographed page of their notebook.
type GuidanceStepDetail struct {
	Prompts  []string `json:"prompts"`
	Required bool     `json:"required"`
	Photos   bool     `json:"photos"`
}

// GuidanceDetail is guidance as the teacher's activity form writes it. Strategies and Checks are the page's fixed
// choices (page.go) this activity offers; no strategies asks the learner to find one unaided. TaskPrompts is one
// prompt for each task in order, "" for none. AfterMarking is asked once the work is marked.
type GuidanceDetail struct {
	Steps           map[string]GuidanceStepDetail `json:"steps"`
	Strategies      []string                      `json:"strategies"`
	ExplainStrategy bool                          `json:"explain_strategy"`
	Checks          []string                      `json:"checks"`
	TaskPrompts     []string                      `json:"task_prompts"`
	AfterMarking    string                        `json:"after_marking"`
}

// offered cleans a choice from one of the page's fixed lists and puts it in the page's order.
func offered(keys []string, list []workLabel, what string) ([]string, error) {
	chosen, err := known(keys, list, what)
	if err != nil {
		return nil, err
	}
	out := make([]string, 0, len(chosen))
	for _, l := range list {
		if slices.Contains(chosen, l.Key) {
			out = append(out, l.Key)
		}
	}
	return out, nil
}

func keysOf(list []workLabel) []string {
	out := make([]string, 0, len(list))
	for _, l := range list {
		out = append(out, l.Key)
	}
	return out
}

func checkGuidanceDetail(d GuidanceDetail) (GuidanceDetail, error) {
	out := GuidanceDetail{Steps: make(map[string]GuidanceStepDetail, len(stepKeys)), ExplainStrategy: d.ExplainStrategy,
		TaskPrompts: make([]string, 0, len(d.TaskPrompts)), AfterMarking: strings.TrimSpace(d.AfterMarking)}
	for key := range d.Steps {
		if !slices.Contains(stepKeys, key) {
			return out, bad("A prompt belongs to Understand, Plan, Solve or Reflect.")
		}
	}
	for _, key := range stepKeys {
		step := d.Steps[key]
		step.Prompts = nonBlank(step.Prompts)
		if len(step.Prompts) > maxStepPrompts {
			return out, bad("Give a step %d prompts or fewer.", maxStepPrompts)
		}
		if over(maxPrompt, step.Prompts...) {
			return out, bad("Keep each prompt under %d characters.", maxPrompt)
		}
		out.Steps[key] = step
	}
	for _, text := range d.TaskPrompts {
		out.TaskPrompts = append(out.TaskPrompts, strings.TrimSpace(text))
	}
	switch {
	case len(out.TaskPrompts) > maxTasks:
		return out, bad("Give each task one prompt at most.")
	case over(maxPrompt, append([]string{out.AfterMarking}, out.TaskPrompts...)...):
		return out, bad("Keep each prompt under %d characters.", maxPrompt)
	}
	var err error
	if out.Strategies, err = offered(d.Strategies, workStrategies, "a strategy"); err != nil {
		return out, err
	}
	out.Checks, err = offered(d.Checks, workChecks, "a check")
	return out, err
}

// asPublished is the guidance a learner may read: work done without prompts carries none, whatever the teacher's
// draft still holds.
func (in GuidanceInput) asPublished() GuidanceInput {
	if in.Detail == nil || prompted(in.Mode) {
		return in
	}
	d := *in.Detail
	d.Steps = make(map[string]GuidanceStepDetail, len(in.Detail.Steps))
	for key, step := range in.Detail.Steps {
		step.Prompts = []string{}
		d.Steps[key] = step
	}
	d.TaskPrompts = []string{}
	in.Detail = &d
	return in
}

// errStepsNeedPage refuses the steps in detail on work that is not written in steps: only an Activity of Integration
// is, on the activity page, so on other work a step marked as needed would hold nothing back.
var errStepsNeedPage = bad("Only an Activity of Integration is worked in steps. Give a practical one prompt for each step.")

// checkFormGuidance checks the guidance written with an activity against the rest of it.
func checkFormGuidance(in ActivityInput) (*GuidanceInput, error) {
	if in.Guidance == nil {
		return nil, nil
	}
	g, err := CheckGuidance(*in.Guidance)
	if err != nil {
		return nil, err
	}
	switch {
	case !slices.Contains(workKinds, in.Kind):
		return nil, bad("Guidance is for an Activity of Integration or a practical.")
	case g.Detail != nil && in.Kind != KindIntegration:
		return nil, errStepsNeedPage
	case g.Detail != nil && len(g.Detail.TaskPrompts) > len(in.Tasks):
		return nil, bad("Give each task one prompt at most.")
	case g.Mode == ModeExam && in.Discussion == DiscussOpen:
		return nil, bad("Work done under exam conditions isn't discussed until it is handed in.")
	case in.followUpOnly() && prompted(g.Mode):
		return nil, errPromptedFollowUp
	}
	return &g, nil
}

// fill puts a version's detail on the guidance a learner reads. Guidance written without one offers every strategy
// and check and needs what work always needed: what is asked, and an answer to each task.
func (g *Guidance) fill(d *GuidanceDetail) {
	defer g.clearForExam()
	g.Strategies, g.Checks, g.TaskPrompts = keysOf(workStrategies), keysOf(workChecks), []string{}
	if d == nil {
		for i := range g.Steps {
			s := &g.Steps[i]
			s.Prompts = nonBlank([]string{s.Prompt})
			s.Required = s.Key == "understand" || s.Key == "solve"
			s.Photos = s.Required
		}
		return
	}
	g.Strategies, g.Checks, g.TaskPrompts = d.Strategies, d.Checks, d.TaskPrompts
	g.ExplainStrategy, g.AfterMarking = d.ExplainStrategy, d.AfterMarking
	for i := range g.Steps {
		s, written := &g.Steps[i], d.Steps[g.Steps[i].Key]
		s.Prompts, s.Required, s.Photos = written.Prompts, written.Required, written.Photos
		s.Prompt, s.Availability = strings.Join(written.Prompts, " "), availableAlways
	}
}

// clearForExam takes every hint off work done under exam conditions: no prompts, no strategies to pick from, no checklist.
func (g *Guidance) clearForExam() {
	if g.Mode != ModeExam {
		return
	}
	g.Strategies, g.Checks, g.TaskPrompts, g.ExplainStrategy = []string{}, []string{}, []string{}, false
	for i := range g.Steps {
		g.Steps[i].Prompt, g.Steps[i].Prompts = "", []string{}
	}
}

func (g *Guidance) needs(step string) bool {
	return slices.ContainsFunc(g.Steps, func(s GuidanceStep) bool { return s.Key == step && s.Required })
}

func planned(w Work) bool {
	return len(w.Plan.Strategies) > 0 || len(w.Plan.Steps) > 0 || w.Plan.Why != "" || w.Plan.Prediction != ""
}

// workReady says what step-by-step work still needs before it is handed in: an answer to each task, and a response
// to each step the teacher marked. Work with no guidance needs what is asked and the answers. The answers are the
// evidence, so no other is asked for; a task shown on an attached page is answered there.
func workReady(w Work, g *Guidance, files []WorkFile) error {
	if w.Understand.Task == "" && (g == nil || g.needs("understand")) {
		return bad("Say what you are being asked to do before you hand in.")
	}
	if g != nil {
		switch {
		case g.needs("plan") && !planned(w):
			return bad("Write your plan before you hand in.")
		case g.ExplainStrategy && len(w.Plan.Strategies) > 0 && w.Plan.Why == "":
			return bad("Say why you chose your strategy before you hand in.")
		}
	}
	for i, a := range w.Solve.Answers {
		place := fmt.Sprintf("%s:%d", placeTask, i+1)
		if a == "" && !slices.ContainsFunc(files, func(f WorkFile) bool { return f.Place == place }) {
			return bad("Add your answer to task %d before you hand in.", i+1)
		}
	}
	if g != nil && g.needs("reflect") && len(w.Reflect) == 0 {
		return bad("Answer a question of the Reflect step before you hand in.")
	}
	return nil
}

// guidanceJSON is the form's guidance as an activity keeps it; nil keeps what is stored.
func guidanceJSON(in *GuidanceInput) ([]byte, error) {
	if in == nil {
		return nil, nil
	}
	raw, err := json.Marshal(in)
	if err != nil {
		return nil, fmt.Errorf("the form's guidance: %w", err)
	}
	return raw, nil
}

// publishWith publishes the guidance written with an activity that is being published, as its next version. The same
// guidance again adds no version, so saving a published activity leaves its guidance as it was.
func publishWith(ctx context.Context, q *dbgen.Queries, activity int64, in ActivityInput, by pgtype.Int8) error {
	if !in.Publish || in.Guidance == nil {
		return nil
	}
	latest, _, err := latestGuidance(ctx, q, activity)
	if err != nil {
		return err
	}
	next := in.Guidance.asPublished()
	if latest != nil && latest.same(next) {
		return nil
	}
	_, err = addGuidance(ctx, q, activity, next, by)
	return err
}

// same says whether publishing in would change nothing a learner reads.
func (g *Guidance) same(in GuidanceInput) bool {
	then := Guidance{Mode: in.Mode, PlaybookAllowed: in.PlaybookAllowed, Steps: make([]GuidanceStep, 0, len(g.Steps)),
		BindingVersion: g.BindingVersion, Framework: g.Framework, FrameworkVersion: g.FrameworkVersion, PublishedAt: g.PublishedAt}
	for _, s := range g.Steps {
		availability := availableAlways
		if s.Key == "reflect" {
			availability = availableAfterFeedback
		}
		then.Steps = append(then.Steps, GuidanceStep{Key: s.Key, Label: s.Label, Prompt: in.Prompts[s.Key], Availability: availability})
	}
	then.fill(in.Detail)
	was, err := json.Marshal(g)
	if err != nil {
		return false
	}
	is, err := json.Marshal(then)
	return err == nil && string(was) == string(is)
}
