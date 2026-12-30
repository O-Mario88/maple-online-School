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

// A project Maple wrote has no teacher who created it. The teacher who set it for the class marks it; where none did, the
// learner's own subject teacher (Edwin, 30 Dec 2026: "the project should be marked by the teacher who set them").
func TestAMapleProjectIsMarkedByTheTeacherWhoSetItElseTheLearnersOwn(t *testing.T) {
	aw := newActivityWorld(t)
	head := aw.w.Person("institution", "headteacher", aw.school)
	aw.exec(`UPDATE institutions_institutionmembership SET role = 'subject_teacher' WHERE user_id = $1`, aw.teacher)
	_, created := aw.staff(aw.w.Person("admin", "", 0), http.MethodPost, "", aw.garden("individual", true))
	id := num(created["id"])
	aw.projectCall(aw.learner, http.MethodPost, id, "start/", nil)
	_, view := aw.projectCall(aw.learner, http.MethodPost, id, "proposal/submit/", map[string]string{"title": "Beds", "aim": "Compare.", "method": "Weigh."})
	team := num(teamOf(view)["id"])
	if team == 0 {
		t.Fatalf("the learner's team = %v", view)
	}
	opens := func(stage string, want map[int64]bool) {
		t.Helper()
		for who, may := range want {
			code, _ := aw.staff(who, http.MethodGet, fmt.Sprintf("projects/%d/", team), nil)
			_, waiting := aw.staff(who, http.MethodGet, "projects/", nil)
			if (code == http.StatusOK) != may || (len(list(waiting["results"])) == 1) != may {
				t.Errorf("%s: teacher %d opens it %d and is listed %d", stage, who, code, len(list(waiting["results"])))
			}
		}
	}
	// aw.teacher takes the class; aw.teacher2 only works at the school.
	opens("nobody set it", map[int64]bool{aw.teacher: true, aw.teacher2: false, head: false})

	set := func(who int64) (int, map[string]any) {
		return aw.staff(who, http.MethodPost, fmt.Sprintf("%d/set/", id), map[string]any{"class_id": aw.class})
	}
	if code, _ := set(aw.teacher2); code != http.StatusNotFound {
		t.Errorf("a teacher sets it for a class they don't teach = %d", code)
	}
	// The timetable gives them the subject there, so they teach it too.
	term := aw.w.Term(aw.school)
	aw.exec(`INSERT INTO scheduling_timetableslot (day_of_week, start_time, end_time, is_active, is_draft, assigned_class_id, institution_id, teacher_id, term_id, subject_id)
		VALUES (1, '08:00', '09:00', true, false, $1, $2, $3, $4, $5)`, aw.class, aw.school, aw.teacher2, term, aw.maths)
	if code, body := set(aw.teacher2); code != http.StatusOK || num(body["class_id"]) != aw.class {
		t.Fatalf("the subject's teacher sets it = %d %v", code, body)
	}
	if code, _ := set(aw.teacher2); code != http.StatusOK {
		t.Errorf("setting it again = %d", code)
	}
	if code, body := set(aw.teacher); code != http.StatusConflict {
		t.Errorf("a second teacher sets it for the same class = %d %v", code, body)
	}
	opens("teacher2 set it", map[int64]bool{aw.teacher: false, aw.teacher2: true, head: false})

	aw.exec(`UPDATE institutions_institutionmembership SET status = 'inactive' WHERE user_id = $1`, aw.teacher2)
	opens("the teacher who set it has left", map[int64]bool{aw.teacher2: false})
	if code, body := set(aw.teacher); code != http.StatusOK {
		t.Errorf("the class's teacher takes it over = %d %v", code, body)
	}
	opens("the class's teacher set it again", map[int64]bool{aw.teacher: true})

	_, own := aw.staff(aw.teacher, http.MethodPost, "", aw.garden("individual", true))
	if code, _ := aw.staff(aw.teacher, http.MethodPost, fmt.Sprintf("%d/set/", num(own["id"])), map[string]any{"class_id": aw.class}); code != http.StatusBadRequest {
		t.Errorf("a teacher's own project is given to its class on its form, not set = %d", code)
	}
}

// Acceptance audit A02: a teacher with no class at the school opened, changed and assessed activity work of learners
// they don't teach. The teacher who made the work, one who teaches the class, and the school's leaders still do.
func TestActivityWorkIsForTheLearnersTeachersAndLeaders(t *testing.T) {
	aw := newActivityWorld(t)
	maker := aw.w.Person("teacher", "subject_teacher", aw.school)
	head := aw.w.Person("institution", "headteacher", aw.school)
	aw.exec(`UPDATE institutions_institutionmembership SET role = 'subject_teacher' WHERE user_id = $1`, aw.teacher)
	_, created := aw.staff(maker, http.MethodPost, "", aw.water(true))
	id := num(created["id"])
	if id == 0 {
		t.Fatalf("the activity = %v", created)
	}
	path := fmt.Sprintf("activities/%d/attempt/", id)
	aw.learnerCall(http.MethodPost, path, nil)
	aw.learnerCall(http.MethodPut, path, map[string]any{"plan": "Shares first", "response": "Each family gets 75 litres.", "evidence": map[string]any{
		"data_calculations": map[string]string{"text": "600 ÷ 8 = 75"}, "recommended_solution": map[string]string{"text": "Share by people."}}})
	if code, body := aw.learnerCall(http.MethodPost, path+"submit/", nil); code != http.StatusOK {
		t.Fatalf("the learner hands in = %d %v", code, body)
	}
	attempt := aw.scalar(`SELECT id FROM activity_attempts WHERE activity_id = $1 AND learner_id = $2`, id, aw.learner)
	reads := []string{fmt.Sprintf("%d/", id), fmt.Sprintf("%d/submissions/", id), fmt.Sprintf("%d/guidance/", id), fmt.Sprintf("%d/follow-up-candidates/", id),
		fmt.Sprintf("attempts/%d/", attempt), fmt.Sprintf("attempts/%d/independence/", attempt)}
	for name, who := range map[string]int64{"the maker": maker, "the class's teacher": aw.teacher, "the head": head} {
		for _, p := range reads {
			if code, body := aw.staff(who, http.MethodGet, p, nil); code != http.StatusOK {
				t.Errorf("%s: GET %s = %d %v", name, p, code, body)
			}
		}
		if _, waiting := aw.staff(who, http.MethodGet, "attempts/", nil); len(list(waiting["results"])) != 1 {
			t.Errorf("%s has %d waiting", name, len(list(waiting["results"])))
		}
	}
	for _, p := range reads {
		if code, _ := aw.staff(aw.teacher2, http.MethodGet, p, nil); code != http.StatusNotFound {
			t.Errorf("a teacher with no class there: GET %s = %d", p, code)
		}
	}
	for p, body := range map[string]any{
		fmt.Sprintf("%d/archive/", id):                        nil,
		fmt.Sprintf("attempts/%d/assessment/", attempt):       map[string]any{"outcome": "returned", "feedback": "Again."},
		fmt.Sprintf("attempts/%d/working/comments/", attempt): map[string]any{"part": "response", "line": 1, "text": "Why?"},
	} {
		if code, answer := aw.staff(aw.teacher2, http.MethodPost, p, body); code != http.StatusNotFound {
			t.Errorf("a teacher with no class there: POST %s = %d %v", p, code, answer)
		}
	}
	for _, page := range []string{"", "attempts/"} {
		if _, mine := aw.staff(aw.teacher2, http.MethodGet, page, nil); len(list(mine["results"])) != 0 {
			t.Errorf("a teacher with no class there is listed %v at %q", mine["results"], page)
		}
	}

	// Maple's own activity: the work is still the learner's teachers'.
	_, maple := aw.staff(aw.w.Person("admin", "", 0), http.MethodPost, "", aw.water(true))
	queue := fmt.Sprintf("%d/submissions/", num(maple["id"]))
	if _, all := aw.staff(aw.teacher, http.MethodGet, queue, nil); len(list(all["results"])) == 0 {
		t.Error("the class's teacher sees nobody on Maple's activity")
	}
	if _, none := aw.staff(aw.teacher2, http.MethodGet, queue, nil); len(list(none["results"])) != 0 {
		t.Errorf("a teacher with no class there sees learners on Maple's activity: %v", none["results"])
	}
}
