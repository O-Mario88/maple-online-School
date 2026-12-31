package subjects

import (
	"fmt"
	"net/http"
	"testing"
)

// teammates is a group project two learners share, with its proposal still to write.
type teammates struct {
	activityWorld
	id        int64
	ruth      int64
	milestone int64
}

func newTeammates(t *testing.T) teammates {
	t.Helper()
	aw := newActivityWorld(t)
	ruth := aw.w.Person("student", "student", aw.school)
	aw.w.Enrol(aw.class, ruth)
	_, project := aw.staff(aw.teacher2, http.MethodPost, "", aw.garden("group", true))
	p := teammates{activityWorld: aw, id: num(project["id"]), ruth: ruth, milestone: milestoneIDs(project)[0]}
	code, body := aw.staff(aw.teacher2, http.MethodPost, fmt.Sprintf("%d/groups/", p.id), map[string]any{"name": "Beans",
		"members": []map[string]any{{"learner_id": aw.learner}, {"learner_id": ruth}}})
	if code != http.StatusOK {
		t.Fatalf("form the group = %d %v", code, body)
	}
	return p
}

// approved has the team's proposal sent and approved, so its milestones are open.
func (p teammates) approved(t *testing.T) teammates {
	t.Helper()
	code, view := p.projectCall(p.learner, http.MethodPost, p.id, "proposal/submit/", map[string]any{"title": "Beds", "aim": "Compare", "method": "Weigh", "resources": ""})
	if code != http.StatusOK {
		t.Fatalf("send the proposal = %d %v", code, view)
	}
	if code, body := p.staff(p.teacher2, http.MethodPost, fmt.Sprintf("projects/%d/proposal/", num(teamOf(view)["id"])), map[string]any{"decision": "approved", "feedback": "Go ahead."}); code != http.StatusOK {
		t.Fatalf("approve = %d %v", code, body)
	}
	return p
}

func TestTeammatesNeverReplaceEachOthersWordsUnseen(t *testing.T) {
	p := newTeammates(t).approved(t)
	step := fmt.Sprintf("milestones/%d/", p.milestone)
	for _, tt := range []struct {
		name, save, handIn string
		read               func(team map[string]any) any
	}{
		{"a milestone", step, step + "submit/", func(team map[string]any) any { return list(team["work"])[0]["evidence"] }},
		{"the final report", "final/", "final/submit/", func(team map[string]any) any { return team["final_report"] }},
	} {
		t.Run(tt.name, func(t *testing.T) {
			if code, body := p.projectCall(p.learner, http.MethodPut, p.id, tt.save, map[string]any{"text": "Bed 1 is 2 m long.", "was": ""}); code != http.StatusOK {
				t.Fatalf("the first save = %d %v", code, body)
			}
			ruths := map[string]any{"text": "Bed 2 is 3 m long.", "was": ""}
			for method, path := range map[string]string{http.MethodPut: tt.save, http.MethodPost: tt.handIn} {
				code, body := p.projectCall(p.ruth, method, p.id, path, ruths)
				if code != http.StatusPreconditionFailed || body["code"] != "stale_revision" {
					t.Errorf("%s over words Ruth never saw = %d %v, want 412", method, code, body)
				}
			}
			// The same save again, because its answer was lost, is not a clash.
			if code, body := p.projectCall(p.learner, http.MethodPut, p.id, tt.save, map[string]any{"text": "Bed 1 is 2 m long.", "was": ""}); code != http.StatusOK {
				t.Errorf("the same save again = %d %v", code, body)
			}
			both := "Bed 1 is 2 m long.\n\nBed 2 is 3 m long."
			code, view := p.projectCall(p.ruth, http.MethodPut, p.id, tt.save, map[string]any{"text": both, "was": "Bed 1 is 2 m long."})
			if code != http.StatusOK || tt.read(teamOf(view)) != both {
				t.Errorf("Ruth's save once she had read it = %d %v", code, tt.read(teamOf(view)))
			}
			// An older app sends no "was" and saves as before.
			if code, body := p.projectCall(p.learner, http.MethodPut, p.id, tt.save, map[string]any{"text": both + " Both face east."}); code != http.StatusOK {
				t.Errorf("a save that doesn't say what it read = %d %v", code, body)
			}
		})
	}
}

func TestTeammatesNeverReplaceEachOthersProposalUnseen(t *testing.T) {
	p := newTeammates(t)
	proposal := func(aim string, was any) map[string]any {
		return map[string]any{"title": "Beds", "aim": aim, "method": "Weigh each harvest", "resources": "A scale", "was": was}
	}
	empty := map[string]any{"title": "", "aim": "", "method": "", "resources": ""}
	if code, body := p.projectCall(p.learner, http.MethodPut, p.id, "proposal/", proposal("Compare the beds", empty)); code != http.StatusOK {
		t.Fatalf("the first save = %d %v", code, body)
	}
	for method, path := range map[string]string{http.MethodPut: "proposal/", http.MethodPost: "proposal/submit/"} {
		if code, body := p.projectCall(p.ruth, method, p.id, path, proposal("Feed more learners", empty)); code != http.StatusPreconditionFailed || body["code"] != "stale_revision" {
			t.Errorf("%s over a proposal Ruth never saw = %d %v, want 412", method, code, body)
		}
	}
	read := map[string]any{"title": "Beds", "aim": "Compare the beds", "method": "Weigh each harvest", "resources": "A scale"}
	if code, body := p.projectCall(p.ruth, http.MethodPost, p.id, "proposal/submit/", proposal("Compare the beds and feed more learners", read)); code != http.StatusOK {
		t.Errorf("sent once she had read it = %d %v", code, body)
	}
}
