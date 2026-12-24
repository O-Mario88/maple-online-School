package subjects

import (
	"fmt"
	"net/http"
	"strings"
	"testing"
)

// steps is the guidance of the teacher's activity form (Edwin's specification of 24 December 2026): several prompts
// for each step, the steps that need a response, the strategies and checks offered, a prompt for each task and the
// question asked once the work is marked.
func steppedGuidance(mode string) map[string]any {
	step := func(required bool, prompts ...string) map[string]any {
		return map[string]any{"prompts": prompts, "required": required, "photos": false}
	}
	return map[string]any{"mode": mode, "playbook_allowed": mode != "exam", "detail": map[string]any{
		"steps": map[string]any{
			"understand": step(true, "What are you being asked to do?", "Which limits matter?"),
			"plan":       step(true, "Why have you chosen this method?"),
			"solve":      step(true),
			"reflect":    step(true, "Does your answer make sense?"),
		},
		"strategies": []string{"compare", "table"}, "explain_strategy": true, "checks": []string{"units", "answered"},
		"task_prompts": []string{"Who uses the most water?", ""}, "after_marking": "What would you do differently next time?",
	}}
}

// The teacher's form writes the guidance with the activity, so a draft keeps it and nobody else reads it. Publishing
// the activity publishes the guidance as its next version, and publishing it again unchanged adds none.
func TestADraftKeepsItsGuidanceAndPublishingTheActivityPublishesIt(t *testing.T) {
	aw := newActivityWorld(t)
	versions := func(id int64) int64 {
		return aw.scalar(`SELECT count(*) FROM activity_guidance WHERE activity_id = $1`, id)
	}
	body := aw.water(false)
	body["guidance"] = steppedGuidance("structured")
	code, draft := aw.staff(aw.teacher2, http.MethodPost, "", body)
	if code != http.StatusCreated {
		t.Fatalf("a draft with guidance = %d %v", code, draft)
	}
	id := num(draft["id"])
	kept, _ := draft["guidance_draft"].(map[string]any)
	detail, _ := kept["detail"].(map[string]any)
	if kept["mode"] != "structured" || fmt.Sprint(detail["strategies"]) != "[table compare]" || versions(id) != 0 {
		t.Fatalf("the draft's guidance = %v with %d versions published", kept, versions(id))
	}

	// A client that sends no guidance leaves what the draft holds.
	_, again := aw.staff(aw.teacher2, http.MethodPut, fmt.Sprintf("%d/", id), aw.water(false))
	if kept, _ := again["guidance_draft"].(map[string]any); kept["mode"] != "structured" {
		t.Errorf("an edit without guidance left %v", again["guidance_draft"])
	}

	body = aw.water(true)
	body["guidance"] = steppedGuidance("structured")
	if code, out := aw.staff(aw.teacher2, http.MethodPut, fmt.Sprintf("%d/", id), body); code != http.StatusOK || versions(id) != 1 {
		t.Fatalf("publishing = %d %v with %d versions", code, out, versions(id))
	}
	if code, _ := aw.staff(aw.teacher2, http.MethodPut, fmt.Sprintf("%d/", id), body); code != http.StatusOK || versions(id) != 1 {
		t.Errorf("publishing it again unchanged = %d with %d versions, want 1", code, versions(id))
	}

	_, view := aw.learnerCall(http.MethodGet, fmt.Sprintf("activities/%d/", id), nil)
	if a, _ := view["activity"].(map[string]any); a["guidance_draft"] != nil {
		t.Errorf("a learner is sent the teacher's own copy of the guidance: %v", a["guidance_draft"])
	}
	g, _ := view["guidance"].(map[string]any)
	steps := list(g["steps"])
	if g["mode"] != "structured" || len(steps) != 4 || fmt.Sprint(steps[0]["prompts"]) != "[What are you being asked to do? Which limits matter?]" ||
		steps[0]["prompt"] != "What are you being asked to do? Which limits matter?" || steps[1]["required"] != true || steps[3]["availability"] != "always" {
		t.Fatalf("the steps a learner reads = %v", g)
	}
	if fmt.Sprint(g["strategies"]) != "[table compare]" || g["explain_strategy"] != true || fmt.Sprint(g["checks"]) != "[answered units]" ||
		fmt.Sprint(g["task_prompts"]) != "[Who uses the most water? ]" || g["after_marking"] != "What would you do differently next time?" {
		t.Errorf("the rest of the guidance = %v", g)
	}
}

// The steps the teacher marked need a response before the work is handed in, and the chosen strategy its reason
// where the teacher asked for one. A step the teacher left unmarked does not hold the work back.
func TestAStepTheTeacherMarkedNeedsAResponseBeforeHandIn(t *testing.T) {
	aw := newActivityWorld(t)
	body := aw.water(true)
	tasks := len(body["tasks"].([]string))
	body["guidance"] = steppedGuidance("structured")
	_, created := aw.staff(aw.teacher2, http.MethodPost, "", body)
	path := fmt.Sprintf("activities/%d/attempt/", num(created["id"]))
	answers := make([]string, tasks)
	for i := range answers {
		answers[i] = "My answer."
	}
	work := map[string]any{"step": "reflect", "understand": map[string]any{"task": "", "information": ""},
		"plan":  map[string]any{"strategies": []string{}, "why": "", "steps": []string{}, "prediction": ""},
		"solve": map[string]any{"answers": answers, "changes": []any{}, "checks": []string{}}, "reflect": map[string]string{}}
	for _, step := range []struct {
		want string
		then func()
	}{
		{"what you are being asked", func() { work["understand"] = map[string]any{"task": "Share the water.", "information": ""} }},
		{"your plan", func() {
			work["plan"] = map[string]any{"strategies": []string{"table"}, "why": "", "steps": []string{}, "prediction": ""}
		}},
		{"why you chose", func() {
			work["plan"] = map[string]any{"strategies": []string{"table"}, "why": "It shows each family.", "steps": []string{}, "prediction": ""}
		}},
		{"Reflect", func() { work["reflect"] = map[string]string{"sense": "Yes, it adds up."} }},
	} {
		if code, out := aw.learnerCall(http.MethodPut, path, map[string]any{"work": work}); code != http.StatusOK {
			t.Fatalf("saving = %d %v", code, out)
		}
		code, out := aw.learnerCall(http.MethodPost, path+"submit/", nil)
		if said, _ := out["detail"].(string); code != http.StatusBadRequest || !strings.Contains(said, step.want) {
			t.Fatalf("handing in = %d %v, want it held back for %q", code, out, step.want)
		}
		step.then()
	}
	if code, out := aw.learnerCall(http.MethodPut, path, map[string]any{"work": work}); code != http.StatusOK {
		t.Fatalf("saving = %d %v", code, out)
	}
	if code, out := aw.learnerCall(http.MethodPost, path+"submit/", nil); code != http.StatusOK {
		t.Errorf("handing in the finished work = %d %v", code, out)
	}
}

// Work with no prompts, and work under exam conditions, never carries the prompts the teacher's draft still holds,
// and an exam is not discussed while it is being done.
func TestWorkWithoutPromptsNeverCarriesTheDraftsPrompts(t *testing.T) {
	aw := newActivityWorld(t)
	for _, mode := range []string{"independent", "exam"} {
		body := aw.water(true)
		body["guidance"] = steppedGuidance(mode)
		code, created := aw.staff(aw.teacher2, http.MethodPost, "", body)
		if code != http.StatusCreated {
			t.Fatalf("%s = %d %v", mode, code, created)
		}
		_, view := aw.learnerCall(http.MethodGet, fmt.Sprintf("activities/%d/", num(created["id"])), nil)
		g, _ := view["guidance"].(map[string]any)
		for _, s := range list(g["steps"]) {
			if s["prompt"] != "" || len(s["prompts"].([]any)) != 0 {
				t.Errorf("%s work prompts the learner: %v", mode, s)
			}
		}
		if len(g["task_prompts"].([]any)) != 0 {
			t.Errorf("%s work prompts each task: %v", mode, g["task_prompts"])
		}
		if draft, _ := created["guidance_draft"].(map[string]any); !strings.Contains(fmt.Sprint(draft), "Which limits matter?") {
			t.Errorf("the teacher's draft lost its prompts: %v", draft)
		}
	}
	body := aw.water(true)
	body["guidance"], body["discussion"] = steppedGuidance("exam"), "open"
	if code, out := aw.staff(aw.teacher2, http.MethodPost, "", body); code != http.StatusBadRequest {
		t.Errorf("an exam discussed while it is done = %d %v", code, out)
	}
	for name, change := range map[string]func(d map[string]any){
		"a strategy the page doesn't offer":  func(d map[string]any) { d["strategies"] = []string{"guess"} },
		"a check the page doesn't offer":     func(d map[string]any) { d["checks"] = []string{"spelling"} },
		"a prompt for a step nobody has":     func(d map[string]any) { d["steps"] = map[string]any{"check": map[string]any{}} },
		"more task prompts than tasks":       func(d map[string]any) { d["task_prompts"] = make([]string, 11) },
		"a prompt longer than a prompt runs": func(d map[string]any) { d["after_marking"] = strings.Repeat("a", 301) },
	} {
		body, g := aw.water(false), steppedGuidance("guided")
		change(g["detail"].(map[string]any))
		body["guidance"] = g
		if code, out := aw.staff(aw.teacher2, http.MethodPost, "", body); code != http.StatusBadRequest {
			t.Errorf("%s = %d %v", name, code, out)
		}
	}
	// A follow-up task is done without prompts, so light and structured support are refused as guided is.
	for _, mode := range []string{"light", "structured", "guided"} {
		body := aw.water(true)
		body["guidance"], body["follow_up_only"] = steppedGuidance(mode), true
		if code, out := aw.staff(aw.teacher2, http.MethodPost, "", body); code != http.StatusBadRequest {
			t.Errorf("a follow-up task with %s support = %d %v", mode, code, out)
		}
	}
}
