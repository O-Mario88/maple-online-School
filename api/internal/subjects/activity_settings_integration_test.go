package subjects

import (
	"context"
	"fmt"
	"net/http"
	"strings"
	"testing"
	"time"
)

// settings is the form's Assignment Settings: whom the work is for and when it opens.
func settings(audience map[string]any, more ...map[string]any) map[string]any {
	out := map[string]any{"purpose": "regular", "difficulty": "intermediate", "participation": "individual", "audience": audience}
	for _, m := range more {
		for k, v := range m {
			out[k] = v
		}
	}
	return out
}

// An activity given to one class, to chosen squads or to chosen learners is met by nobody else: it is in nobody
// else's list, it does not open for them by its address, and the class's missing work doesn't count them.
func TestAnActivityReachesOnlyThoseItIsGivenTo(t *testing.T) {
	aw := newActivityWorld(t)
	other := aw.classmate(t)
	squad := aw.scalar(`INSERT INTO study_squads (slug, name, class_id) VALUES ('given-squad-' || $1::bigint, 'Fractions squad', $1) RETURNING id`, aw.class)
	t.Cleanup(func() { _, _ = aw.w.Pool.Exec(context.Background(), `DELETE FROM study_squads WHERE id = $1`, squad) })
	aw.exec(`INSERT INTO study_squad_members (squad_id, user_id, member_key, display_name, avatar_asset) VALUES ($1, $2, 'me', 'Me', '')`, squad, aw.learner)
	elsewhere := aw.w.Class(aw.school, aw.teacher2)

	give := func(audience map[string]any) int64 {
		t.Helper()
		body := aw.water(true)
		body["settings"] = settings(audience)
		code, out := aw.staff(aw.teacher2, http.MethodPost, "", body)
		if code != http.StatusCreated {
			t.Fatalf("giving it to %v = %d %v", audience, code, out)
		}
		return num(out["id"])
	}
	for _, c := range []struct {
		name        string
		audience    map[string]any
		mine, their bool
	}{
		{"everyone at the level", map[string]any{"to": "level"}, true, true},
		{"the class", map[string]any{"to": "class", "class_id": aw.class}, true, true},
		{"another class of the level", map[string]any{"to": "class", "class_id": elsewhere}, false, false},
		{"a squad", map[string]any{"to": "squads", "class_id": aw.class, "squad_ids": []int64{squad}}, true, false},
		{"one learner", map[string]any{"to": "learners", "class_id": aw.class, "learner_ids": []int64{other}}, false, true},
	} {
		id := give(c.audience)
		for who, want := range map[int64]bool{aw.learner: c.mine, other: c.their} {
			code, _ := aw.w.Call(who, http.MethodGet, fmt.Sprintf("/api/v1/learner/subjects/class-%d/activities/%d/", aw.class, id), nil)
			if (code == http.StatusOK) != want {
				t.Errorf("%s: opening it as %d = %d, want open %v", c.name, who, code, want)
			}
			_, page := aw.get(who, fmt.Sprintf("class-%d/", aw.class))
			listed := false
			for _, a := range list(page["activities"]) {
				listed = listed || num(a["id"]) == id
			}
			if listed != want {
				t.Errorf("%s: listed for %d = %v, want %v", c.name, who, listed, want)
			}
		}
		given := 0
		for _, yes := range []bool{c.mine, c.their} {
			if yes {
				given++
			}
		}
		_, queue := aw.staff(aw.teacher2, http.MethodGet, fmt.Sprintf("%d/submissions/", id), nil)
		if got := len(list(queue["results"])); got != given {
			t.Errorf("%s: the marking queue lists %d learners, want %d", c.name, got, given)
		}
		_, support := aw.support(aw.teacher)
		for _, a := range list(support["activities"]) {
			if num(a["id"]) == id && int(num(a["learners"])) != given {
				t.Errorf("%s: the class's missing work counts %v learners, want %d", c.name, a["learners"], given)
			}
		}
	}

	// A learner who leaves the squad no longer meets the work, unless they have begun it.
	id := give(map[string]any{"to": "squads", "class_id": aw.class, "squad_ids": []int64{squad}})
	begun := give(map[string]any{"to": "squads", "class_id": aw.class, "squad_ids": []int64{squad}})
	if code, out := aw.learnerCall(http.MethodPut, fmt.Sprintf("activities/%d/attempt/", begun), map[string]any{"understanding": "Share it."}); code != http.StatusOK {
		t.Fatalf("beginning = %d %v", code, out)
	}
	aw.exec(`UPDATE study_squad_members SET removed_at = now() WHERE squad_id = $1`, squad)
	if code, _ := aw.learnerCall(http.MethodGet, fmt.Sprintf("activities/%d/", id), nil); code != http.StatusNotFound {
		t.Errorf("after leaving the squad it opens = %d", code)
	}
	if code, _ := aw.learnerCall(http.MethodGet, fmt.Sprintf("activities/%d/", begun), nil); code != http.StatusOK {
		t.Errorf("work already begun = %d, want it kept", code)
	}

	// An edit that says nothing of the settings never widens who receives it.
	again := give(map[string]any{"to": "learners", "class_id": aw.class, "learner_ids": []int64{other}})
	_, out := aw.staff(aw.teacher2, http.MethodPut, fmt.Sprintf("%d/", again), aw.water(true))
	kept, _ := out["settings"].(map[string]any)
	if a, _ := kept["audience"].(map[string]any); a["to"] != "learners" || fmt.Sprint(a["learner_ids"]) != fmt.Sprintf("[%d]", other) {
		t.Errorf("an edit without settings left %v", kept)
	}
	if code, _ := aw.learnerCall(http.MethodGet, fmt.Sprintf("activities/%d/", again), nil); code != http.StatusNotFound {
		t.Errorf("an edit without settings opened it to everyone: %d", code)
	}
}

// Work opens on its day, and a request the settings don't allow is refused with what to do about it.
func TestAnActivityOpensOnItsDayAndItsSettingsAreChecked(t *testing.T) {
	aw := newActivityWorld(t)
	class := map[string]any{"to": "class", "class_id": aw.class}
	body := aw.water(true)
	body["settings"] = settings(class, map[string]any{"opens_at": time.Now().Add(48 * time.Hour)})
	_, out := aw.staff(aw.teacher2, http.MethodPost, "", body)
	id := num(out["id"])
	if code, _ := aw.learnerCall(http.MethodGet, fmt.Sprintf("activities/%d/", id), nil); code != http.StatusNotFound {
		t.Errorf("before its day it opens = %d", code)
	}
	aw.exec(`UPDATE learning_activities SET opens_at = now() - interval '1 minute' WHERE id = $1`, id)
	if code, _ := aw.learnerCall(http.MethodGet, fmt.Sprintf("activities/%d/", id), nil); code != http.StatusOK {
		t.Errorf("on its day = %d", code)
	}

	stranger, theirs := aw.w.Person("student", "", 0), aw.w.Class(aw.w.School("Next door"), aw.outsider)
	for name, s := range map[string]map[string]any{
		"another school's class":      settings(map[string]any{"to": "class", "class_id": theirs}),
		"no class named":              settings(map[string]any{"to": "class"}),
		"no squad chosen":             settings(map[string]any{"to": "squads", "class_id": aw.class}),
		"a squad of another class":    settings(map[string]any{"to": "squads", "class_id": aw.class, "squad_ids": []int64{1 << 40}}),
		"a learner not in the class":  settings(map[string]any{"to": "learners", "class_id": aw.class, "learner_ids": []int64{stranger}}),
		"an audience nobody has":      settings(map[string]any{"to": "parents"}),
		"a purpose nobody has":        settings(class, map[string]any{"purpose": "homework"}),
		"opening after it is due":     settings(class, map[string]any{"opens_at": time.Now().Add(96 * time.Hour)}),
		"a difficulty nobody has":     settings(class, map[string]any{"difficulty": "impossible"}),
		"participation nobody offers": settings(class, map[string]any{"participation": "crowd"}),
	} {
		body := aw.water(true)
		body["settings"], body["due_at"] = s, time.Now().Add(72*time.Hour)
		if code, out := aw.staff(aw.teacher2, http.MethodPost, "", body); code != http.StatusBadRequest {
			t.Errorf("%s = %d %v", name, code, out)
		}
	}
	// A draft is saved before its squads are chosen.
	body = aw.water(false)
	body["settings"] = settings(map[string]any{"to": "squads", "class_id": aw.class})
	if code, out := aw.staff(aw.teacher2, http.MethodPost, "", body); code != http.StatusCreated {
		t.Errorf("a draft with no squads yet = %d %v", code, out)
	}
}

// What the teacher marks against is the teacher's: the expected responses, results, conclusions and misconceptions
// come back to staff and are in nothing a learner is sent, before or after they hand in.
func TestTheMarkingGuideIsNeverSentToALearner(t *testing.T) {
	aw := newActivityWorld(t)
	body := aw.water(true)
	body["settings"] = settings(map[string]any{"to": "class", "class_id": aw.class})
	body["teacher_guide"] = map[string]any{
		"expected": map[string]string{"understand": "SECRET-understand", "solve": "SECRET-solve"},
		"results":  []map[string]string{{"label": "Share of one family", "value": "SECRET-75"}}, "conclusions": "SECRET-conclusion",
		"misconceptions": []string{"SECRET-denominators"}, "other_methods": true, "part_marks": true,
	}
	body["form"] = map[string]any{"note": "SECRET-form"}
	rubric := body["rubric"].(map[string]any)["criteria"].([]any)
	rubric[0].(map[string]any)["part"], rubric[1].(map[string]any)["second_part"] = "solve", true
	body["second_part"] = map[string]any{"prompt": "The borehole gives half.", "teacher_notes": "", "detail": map[string]any{
		"title": "Half the water", "intro": "The borehole gives half.", "heading": "Revisit", "table_note": "", "challenge": "condition", "minutes": 10,
		"show_percent": true, "squad_before": false,
		"change":    map[string]any{"label": "Water", "currency": "litres", "from": 600, "to": 300, "per": "a day"},
		"questions": []map[string]any{{"kind": "text", "prompt": "What changes?", "placeholder": "", "fields": []any{}, "options": []string{}}}}}
	shown := aw.item("Sharing notes", "notes", "institution", "published", aw.maths, aw.level, aw.topics[0], aw.school)
	body["task_details"] = []map[string]any{{"competency_id": aw.outcomes[0], "resource_id": shown}}

	code, out := aw.staff(aw.teacher2, http.MethodPost, "", body)
	if code != http.StatusCreated {
		t.Fatalf("writing it = %d %v", code, out)
	}
	staff := fmt.Sprint(out)
	for _, part := range []string{"SECRET-understand", "SECRET-75", "SECRET-conclusion", "SECRET-denominators", "SECRET-form", "part:solve", "per:a day", "challenge:condition"} {
		if !strings.Contains(staff, part) {
			t.Errorf("the teacher is not sent %s", part)
		}
	}
	id := num(out["id"])
	path := fmt.Sprintf("activities/%d/", id)
	_, before := aw.learnerCall(http.MethodGet, path, nil)
	work := map[string]any{"step": "solve", "understand": map[string]any{"task": "Share it.", "information": ""},
		"plan":  map[string]any{"strategies": []string{}, "why": "", "steps": []string{}, "prediction": ""},
		"solve": map[string]any{"answers": []string{"a", "b", "c"}, "changes": []any{}, "checks": []string{}}, "reflect": map[string]string{}}
	aw.learnerCall(http.MethodPut, path+"attempt/", map[string]any{"work": work})
	if code, out := aw.learnerCall(http.MethodPost, path+"attempt/submit/", nil); code != http.StatusOK {
		t.Fatalf("handing in = %d %v", code, out)
	}
	_, after := aw.learnerCall(http.MethodGet, path, nil)
	if sent := fmt.Sprint(before, after); strings.Contains(sent, "SECRET") {
		t.Errorf("a learner is sent the marking guide: %s", sent)
	}
	details := list(after["activity"].(map[string]any)["task_details"])
	if len(details) != 1 || fmt.Sprint(details[0]["resource"]) != fmt.Sprint(map[string]any{"id": shown, "title": "Sharing notes", "kind": "notes"}) {
		t.Errorf("the task's resource = %v", details)
	}
	second, _ := after["activity"].(map[string]any)["second_part"].(map[string]any)
	if d, _ := second["detail"].(map[string]any); d["show_percent"] != true {
		t.Errorf("Part 2 = %v", second)
	}
	guide := aw.item("Answers", "teacher_guide", "institution", "published", aw.maths, aw.level, aw.topics[0], aw.school)
	theirs := aw.item("Next door's notes", "notes", "institution", "published", aw.maths, aw.level, aw.topics[0], aw.w.School("Next door"))
	for name, change := range map[string]func(b map[string]any){
		"a teacher's guide as a resource":                       func(b map[string]any) { b["task_details"] = []map[string]any{{"resource_id": guide}} },
		"another school's item":                                 func(b map[string]any) { b["task_details"] = []map[string]any{{"resource_id": theirs}} },
		"a task assessing an outcome the activity doesn't list": func(b map[string]any) { b["task_details"] = []map[string]any{{"competency_id": aw.outcomes[1]}} },
		"more task details than tasks":                          func(b map[string]any) { b["task_details"] = make([]map[string]any, 4) },
		"a resource nobody published": func(b map[string]any) {
			b["task_details"] = []map[string]any{{"resource_id": "7e0f3a52-0d0a-4d0e-8a3e-0d5f5c1f0a11"}}
		},
		"an expected response to no step": func(b map[string]any) {
			b["teacher_guide"] = map[string]any{"expected": map[string]string{"check": "x"}}
		},
	} {
		b := aw.water(false)
		change(b)
		if code, out := aw.staff(aw.teacher2, http.MethodPost, "", b); code != http.StatusBadRequest {
			t.Errorf("%s = %d %v", name, code, out)
		}
	}
}

// Where a squad may talk before the work is done, how much help each learner had is not known, so the work never
// counts as independent.
func TestWorkASquadCouldDiscussIsNotCountedAsIndependent(t *testing.T) {
	aw := newActivityWorld(t)
	support := func(discussion string) string {
		body := aw.water(true)
		body["discussion"], body["guidance"] = discussion, map[string]any{"mode": "independent"}
		_, out := aw.staff(aw.teacher2, http.MethodPost, "", body)
		id := num(out["id"])
		aw.learnerCall(http.MethodPut, fmt.Sprintf("activities/%d/attempt/", id), map[string]any{"understanding": "Share it."})
		var said string
		if err := aw.w.Pool.QueryRow(t.Context(), `SELECT learning_activity_support(activity_id, guidance_id) FROM activity_attempts WHERE activity_id = $1`, id).Scan(&said); err != nil {
			t.Fatal(err)
		}
		return said
	}
	if got := support("after_hand_in"); got != "independent" {
		t.Errorf("work done alone reads %q", got)
	}
	if got := support("open"); got != "unknown" {
		t.Errorf("work discussed while it was done reads %q", got)
	}
}
