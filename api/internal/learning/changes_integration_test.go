package learning

import (
	"context"
	"fmt"
	"net/http"
	"strings"
	"testing"
	"time"
)

func workURL(id int64, rest string) string { return fmt.Sprintf("%s%d/%s", assessmentsURL, id, rest) }

// handIn puts a learner's work in, as the workspace does.
func (w *world) handIn(work, learner int64) {
	w.t.Helper()
	if _, err := w.pool.Exec(context.Background(), `INSERT INTO assessments_submission (assessment_id, student_id, status, submitted_at, answers_data)
		VALUES ($1, $2, 'submitted', now(), '{"text":"x"}')`, work, learner); err != nil {
		w.t.Fatal(err)
	}
}

func with(body map[string]any, more map[string]any) map[string]any {
	out := map[string]any{}
	for k, v := range body {
		out[k] = v
	}
	for k, v := range more {
		out[k] = v
	}
	return out
}

func titles(notes []note) string {
	var all []string
	for _, n := range notes {
		all = append(all, n.title)
	}
	return strings.Join(all, " | ")
}

// Audit A27 (AN-draft): a saved draft could never be opened, edited, published or deleted.
func TestADraftIsEditedThenPublishedAndTellsItsLearnersOnce(t *testing.T) {
	w := newWorld(t)
	school := w.school("Draft School")
	teacher, colleague := w.person("teacher", "subject_teacher", school), w.person("teacher", "subject_teacher", school)
	learner := w.person("student", "student", school)
	space := w.class(teacher, school, learner)
	_, a := w.call(teacher, http.MethodPost, assessmentsURL, workFor(false, []int64{space}, nil))
	id := idOf(a)

	for name, who := range map[string]int64{"a colleague": colleague, "the learner": learner} {
		if code, _ := w.call(who, http.MethodPatch, workURL(id, ""), workFor(true, []int64{space}, nil)); code != http.StatusNotFound && code != http.StatusForbidden && code != http.StatusBadRequest {
			t.Errorf("%s changed the draft: %d", name, code)
		}
	}
	code, out := w.call(teacher, http.MethodPatch, workURL(id, ""), with(workFor(false, []int64{space}, nil), map[string]any{"title": "Reach again"}))
	if code != http.StatusOK || out["title"] != "Reach again" || out["is_published"] != false {
		t.Fatalf("edit the draft: %d %v", code, out)
	}
	if n := w.notes(learner); len(n) != 0 {
		t.Errorf("editing a draft told the learner: %v", n)
	}
	code, out = w.call(teacher, http.MethodPatch, workURL(id, ""), with(workFor(true, []int64{space}, nil), map[string]any{"title": "Reach again"}))
	if code != http.StatusOK || out["is_published"] != true || out["learners_reached"] != 1.0 {
		t.Fatalf("publish the draft: %d %v", code, out)
	}
	if got := titles(w.notes(learner)); got != "New work: Reach again" {
		t.Errorf("the learner was told %q", got)
	}
	if code, out := w.call(teacher, http.MethodPatch, workURL(id, ""), workFor(false, []int64{space}, nil)); code != http.StatusConflict || out["code"] != "still_set" {
		t.Errorf("set work became a draft: %d %v", code, out)
	}
}

func TestOnlyADraftNeverSetIsDeleted(t *testing.T) {
	w := newWorld(t)
	school := w.school("Delete School")
	teacher, colleague := w.person("teacher", "subject_teacher", school), w.person("teacher", "subject_teacher", school)
	space := w.class(teacher, school, w.person("student", "student", school))
	_, draft := w.call(teacher, http.MethodPost, assessmentsURL, workFor(false, []int64{space}, nil))
	_, set := w.call(teacher, http.MethodPost, assessmentsURL, workFor(true, []int64{space}, nil))

	if code, _ := w.call(colleague, http.MethodDelete, workURL(idOf(draft), ""), nil); code != http.StatusNotFound {
		t.Errorf("a colleague deleted the draft: %d", code)
	}
	if code, out := w.call(teacher, http.MethodDelete, workURL(idOf(set), ""), nil); code != http.StatusConflict || out["code"] != "still_set" {
		t.Errorf("set work was deleted: %d %v", code, out)
	}
	if code, out := w.call(teacher, http.MethodDelete, workURL(idOf(draft), ""), nil); code != http.StatusNoContent {
		t.Fatalf("delete the draft: %d %v", code, out)
	}
	if code, _ := w.call(teacher, http.MethodGet, workURL(idOf(draft), ""), nil); code != http.StatusNotFound {
		t.Errorf("the deleted draft still opens: %d", code)
	}
}

// Audit A27 (AN-edit): published work could not be corrected, moved or withdrawn.
func TestAChangeToSetWorkTellsThoseStillToHandItIn(t *testing.T) {
	w := newWorld(t)
	school := w.school("Change School")
	teacher := w.person("teacher", "subject_teacher", school)
	waiting, done, parent := w.person("student", "student", school), w.person("student", "student", school), w.person("parent", "", 0)
	w.linkParent(parent, waiting, "approved")
	space := w.class(teacher, school, waiting, done)
	body := workFor(true, []int64{space}, nil)
	_, a := w.call(teacher, http.MethodPost, assessmentsURL, body)
	id := idOf(a)
	w.handIn(id, done)

	due := time.Now().Add(72 * time.Hour).UTC().Format(time.RFC3339)
	if code, out := w.call(teacher, http.MethodPatch, workURL(id, ""), with(body, map[string]any{"due_at": due})); code != http.StatusOK {
		t.Fatalf("move the date: %d %v", code, out)
	}
	if got := titles(w.notes(waiting)); got != "New work: Reach | Work changed: Reach" {
		t.Errorf("the learner still to hand in was told %q", got)
	}
	if n := w.notes(parent); len(n) != 2 || !strings.Contains(n[1].title, "Work changed for ") {
		t.Errorf("the parent was told %v", n)
	}
	if got := titles(w.notes(done)); got != "New work: Reach" {
		t.Errorf("the learner who handed in was told %q", got)
	}
	// Saving the same again tells nobody.
	w.call(teacher, http.MethodPatch, workURL(id, ""), with(body, map[string]any{"due_at": due}))
	if n := w.notes(waiting); len(n) != 2 {
		t.Errorf("an unchanged save told the learner again: %v", n)
	}
	if code, out := w.call(teacher, http.MethodPatch, workURL(id, ""), with(body, map[string]any{"due_at": due, "max_score": "50"})); code != http.StatusConflict || out["code"] != "handed_in" {
		t.Errorf("the marks changed under a hand-in: %d %v", code, out)
	}
	past := time.Now().Add(-72 * time.Hour).UTC().Format(time.RFC3339)
	if code, _ := w.call(teacher, http.MethodPatch, workURL(id, ""), with(body, map[string]any{"due_at": past})); code != http.StatusBadRequest {
		t.Errorf("a new due date in the past: %d", code)
	}
}

func TestWithdrawnWorkLeavesThoseWhoHadNotHandedItIn(t *testing.T) {
	w := newWorld(t)
	school := w.school("Withdraw School")
	teacher := w.person("teacher", "subject_teacher", school)
	waiting, done := w.person("student", "student", school), w.person("student", "student", school)
	space := w.class(teacher, school, waiting, done)
	body := workFor(true, []int64{space}, nil)
	_, a := w.call(teacher, http.MethodPost, assessmentsURL, body)
	id := idOf(a)
	w.handIn(id, done)

	if code, _ := w.call(teacher, http.MethodPost, workURL(id, "withdraw/"), map[string]any{"reason": " "}); code != http.StatusBadRequest {
		t.Errorf("withdrawn with no reason: %d", code)
	}
	if code, out := w.call(teacher, http.MethodPost, workURL(id, "withdraw/"), map[string]any{"reason": "I set the wrong page."}); code != http.StatusNoContent {
		t.Fatalf("withdraw: %d %v", code, out)
	}
	if n := w.notes(waiting); len(n) != 2 || n[1].title != "Work withdrawn: Reach" || !strings.Contains(n[1].body, "I set the wrong page.") {
		t.Errorf("the learner still to hand in was told %v", n)
	}
	if n := w.notes(done); len(n) != 1 {
		t.Errorf("the learner who handed in was told %v", n)
	}
	for name, c := range map[string]struct {
		learner int64
		sees    bool
	}{"still to hand in": {waiting, false}, "handed in": {done, true}} {
		if _, page := w.call(c.learner, http.MethodGet, assessmentsURL, nil); contains(ids(page), id) != c.sees {
			t.Errorf("%s: sees the withdrawn work = %v", name, !c.sees)
		}
	}
	if code, out := w.call(teacher, http.MethodPost, workURL(id, "withdraw/"), map[string]any{"reason": "Again."}); code != http.StatusConflict || out["code"] != "not_set" {
		t.Errorf("withdrawn twice: %d %v", code, out)
	}
	if code, out := w.call(teacher, http.MethodDelete, workURL(id, ""), nil); code != http.StatusConflict {
		t.Errorf("withdrawn work was deleted: %d %v", code, out)
	}
	if code, out := w.call(teacher, http.MethodPatch, workURL(id, ""), body); code != http.StatusOK || out["is_published"] != true {
		t.Errorf("set again: %d %v", code, out)
	}
}

// Work saved before the form kept a format is opened with the one it is drawn with, and its rubric rows are named by the
// form. Neither changes what handed-in work is marked by; a line's weight does.
func TestHandedInWorkIsChangedOnlyByWhatMarksIt(t *testing.T) {
	w := newWorld(t)
	school := w.school("Same Marking School")
	teacher := w.person("teacher", "subject_teacher", school)
	done := w.person("student", "student", school)
	space := w.class(teacher, school, done)
	rubric := func(id string, first, second int) []map[string]any {
		return []map[string]any{{"id": id, "criteria": "Method", "weight": first, "levels": 4}, {"criteria": "Answer", "weight": second, "levels": 4}}
	}
	work := func(config map[string]any) map[string]any {
		config["class_ids"] = []int64{space}
		return with(workFor(true, nil, nil), map[string]any{"builder_config": config})
	}
	_, a := w.call(teacher, http.MethodPost, assessmentsURL, work(map[string]any{"rubric": rubric("a", 60, 40)}))
	id := idOf(a)
	w.handIn(id, done)

	if code, out := w.call(teacher, http.MethodPatch, workURL(id, ""), work(map[string]any{"format": "homework", "rubric": rubric("b", 60, 40)})); code != http.StatusOK {
		t.Errorf("the same marking under another name: %d %v", code, out)
	}
	if code, out := w.call(teacher, http.MethodPatch, workURL(id, ""), work(map[string]any{"format": "homework", "rubric": rubric("b", 50, 50)})); code != http.StatusConflict || out["code"] != "handed_in" {
		t.Errorf("another weight under a hand-in: %d %v", code, out)
	}
	if code, out := w.call(teacher, http.MethodPatch, workURL(id, ""), work(map[string]any{"format": "essay", "rubric": rubric("b", 60, 40)})); code != http.StatusConflict || out["code"] != "handed_in" {
		t.Errorf("another format under a hand-in: %d %v", code, out)
	}
}
