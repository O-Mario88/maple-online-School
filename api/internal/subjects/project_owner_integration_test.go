package subjects

import (
	"fmt"
	"net/http"
	"testing"
)

// Edwin, 30 Dec 2026: a teacher opens, changes and accepts work "only [on] the project they have created strictly",
// "a strict rule for every teacher". Before, any teacher of the school could (acceptance audit A02).
func TestOnlyTheTeacherWhoCreatedAProjectOpensOrAcceptsItsWork(t *testing.T) {
	aw := newActivityWorld(t)
	colleague := aw.w.Person("teacher", "subject_teacher", aw.school)
	head := aw.w.Person("institution", "headteacher", aw.school)
	_, created := aw.staff(aw.teacher2, http.MethodPost, "", aw.garden("individual", true))
	id, milestones := num(created["id"]), milestoneIDs(created)
	rubric, _ := created["rubric"].(map[string]any)
	call := func(method, path string, body any) map[string]any {
		t.Helper()
		code, view := aw.projectCall(aw.learner, method, id, path, body)
		if code != http.StatusOK {
			t.Fatalf("the learner's %s = %d %v", path, code, view)
		}
		return view
	}
	call(http.MethodPost, "start/", nil)
	team := num(teamOf(call(http.MethodPost, "proposal/submit/", map[string]string{"title": "Beds", "aim": "Compare beds.", "method": "Weigh them."}))["id"])
	approve := map[string]string{"decision": "approved", "feedback": "Go ahead."}
	accept := map[string]string{"decision": "accepted", "feedback": "Good."}
	attempt := aw.scalar(`SELECT attempt_id FROM project_team_members WHERE team_id = $1`, team)
	var results []map[string]any
	for _, c := range list(rubric["criteria"]) {
		results = append(results, map[string]any{"criterion_id": num(c["id"]), "level": "developing", "marks": 6})
	}
	assessment := map[string]any{"outcome": "assessed", "feedback": "Well measured.", "criteria": results}

	// Every way to a learner's project work, each refused as if it weren't there.
	refused := func(stage string) {
		t.Helper()
		for name, who := range map[string]int64{"a colleague": colleague, "the class teacher": aw.teacher, "the head": head} {
			for _, c := range []struct {
				method, path string
				body         any
			}{
				{http.MethodGet, fmt.Sprintf("projects/%d/", team), nil},
				{http.MethodPost, fmt.Sprintf("projects/%d/proposal/", team), approve},
				{http.MethodPost, fmt.Sprintf("projects/%d/milestones/%d/", team, milestones[0]), accept},
				{http.MethodPost, fmt.Sprintf("projects/%d/return/", team), map[string]string{"feedback": "Do it again."}},
				{http.MethodPost, fmt.Sprintf("projects/%d/rotate-roles/", team), nil},
				{http.MethodGet, fmt.Sprintf("attempts/%d/", attempt), nil},
				{http.MethodPost, fmt.Sprintf("attempts/%d/assessment/", attempt), assessment},
				{http.MethodGet, fmt.Sprintf("attempts/%d/independence/", attempt), nil},
				{http.MethodGet, fmt.Sprintf("%d/", id), nil},
				{http.MethodPut, fmt.Sprintf("%d/", id), aw.garden("individual", true)},
				{http.MethodPost, fmt.Sprintf("%d/archive/", id), nil},
				{http.MethodGet, fmt.Sprintf("%d/submissions/", id), nil},
				{http.MethodGet, fmt.Sprintf("%d/follow-up-candidates/", id), nil},
			} {
				if code, body := aw.staff(who, c.method, c.path, c.body); code != http.StatusNotFound {
					t.Errorf("%s, %s: %s %s = %d %v", stage, name, c.method, c.path, code, body)
				}
			}
			for _, page := range []string{"", "projects/"} {
				if _, mine := aw.staff(who, http.MethodGet, page, nil); len(list(mine["results"])) != 0 {
					t.Errorf("%s, %s is listed a project that isn't theirs at %q: %v", stage, name, page, mine)
				}
			}
		}
	}

	refused("a proposal waiting")
	if code, body := aw.staff(aw.teacher2, http.MethodPost, fmt.Sprintf("projects/%d/proposal/", team), approve); code != http.StatusOK {
		t.Fatalf("its creator approves the proposal = %d %v", code, body)
	}
	for _, m := range milestones {
		call(http.MethodPost, fmt.Sprintf("milestones/%d/submit/", m), map[string]string{"text": "Done"})
	}
	refused("milestones waiting")
	for _, m := range milestones {
		if code, body := aw.staff(aw.teacher2, http.MethodPost, fmt.Sprintf("projects/%d/milestones/%d/", team, m), accept); code != http.StatusOK {
			t.Fatalf("its creator accepts a milestone = %d %v", code, body)
		}
	}
	call(http.MethodPost, "final/submit/", map[string]string{"text": "Bed A fed the most."})
	refused("the final report waiting")
	if code, body := aw.staff(aw.teacher2, http.MethodPost, fmt.Sprintf("attempts/%d/assessment/", attempt), assessment); code != http.StatusCreated {
		t.Fatalf("its creator assesses it = %d %v", code, body)
	}
}

// A project Maple wrote was created by no teacher, so under the strict rule no teacher opens a learner's work on it.
func TestNoTeacherOpensWorkOnAProjectMapleWrote(t *testing.T) {
	aw := newActivityWorld(t)
	_, created := aw.staff(aw.w.Person("admin", "", 0), http.MethodPost, "", aw.garden("individual", true))
	id := num(created["id"])
	_, view := aw.projectCall(aw.learner, http.MethodPost, id, "start/", nil)
	_, view = aw.projectCall(aw.learner, http.MethodPost, id, "proposal/submit/", map[string]string{"title": "Beds", "aim": "Compare.", "method": "Weigh."})
	team := num(teamOf(view)["id"])
	if team == 0 {
		t.Fatalf("the learner's team = %v", view)
	}
	for _, who := range []int64{aw.teacher, aw.teacher2} {
		if code, _ := aw.staff(who, http.MethodGet, fmt.Sprintf("projects/%d/", team), nil); code != http.StatusNotFound {
			t.Errorf("opening it = %d", code)
		}
		if _, waiting := aw.staff(who, http.MethodGet, "projects/", nil); len(list(waiting["results"])) != 0 {
			t.Errorf("it waits for a teacher who didn't create it: %v", waiting)
		}
	}
}
