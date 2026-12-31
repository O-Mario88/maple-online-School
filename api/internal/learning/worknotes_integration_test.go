package learning

import (
	"context"
	"net/http"
	"strconv"
	"strings"
	"testing"
)

type note struct{ title, body, link string }

func (w *world) notes(user int64) []note {
	w.t.Helper()
	rows, err := w.pool.Query(context.Background(), `SELECT title, body, link FROM inbox_notifications WHERE user_id = $1 ORDER BY id`, user)
	if err != nil {
		w.t.Fatal(err)
	}
	defer rows.Close()
	var out []note
	for rows.Next() {
		var n note
		if err := rows.Scan(&n.title, &n.body, &n.link); err != nil {
			w.t.Fatal(err)
		}
		out = append(out, n)
	}
	if err := rows.Err(); err != nil {
		w.t.Fatal(err)
	}
	return out
}

// Audit finding F-016: nobody was told when work was set or marked.
func TestLearnersAndTheirParentsAreToldWhenWorkIsSetAndMarked(t *testing.T) {
	w := newWorld(t)
	school := w.school("Notes School")
	teacher := w.person("teacher", "subject_teacher", school)
	learner := w.person("student", "student", school)
	outside := w.person("student", "student", school)
	parent, stranger := w.person("parent", "", 0), w.person("parent", "", 0)
	w.linkParent(parent, learner, "approved")
	if _, err := w.pool.Exec(context.Background(), `
		WITH p AS (INSERT INTO accounts_parentprofile (user_id) VALUES ($1) RETURNING id)
		INSERT INTO parent_portal_parentstudentlink (relationship_type, consent_status, linked_at, parent_profile_id, student_profile_id)
		SELECT 'father', 'pending', now(), p.id, sp.id FROM p, accounts_studentprofile sp WHERE sp.user_id = $2`, stranger, learner); err != nil {
		t.Fatal(err)
	}
	space := w.class(teacher, school, learner)

	if code, out := w.call(teacher, http.MethodPost, assessmentsURL, workFor(false, []int64{space}, nil)); code != http.StatusCreated {
		t.Fatalf("draft: %d %v", code, out)
	}
	if n := w.notes(learner); len(n) != 0 {
		t.Errorf("a draft tells nobody: %v", n)
	}
	// The space and the class behind it reach the learner twice, and they are told once.
	_, a := w.call(teacher, http.MethodPost, assessmentsURL, workFor(true, []int64{space}, []int64{w.schoolClass(space)}))
	work := "/learn/assignments/" + strconv.FormatInt(idOf(a), 10)
	if n := w.notes(learner); len(n) != 1 || n[0].title != "New work: Reach" || n[0].link != work || !strings.Contains(n[0].body, "set this work.") {
		t.Fatalf("the learner's note about new work: %v", n)
	}
	if n := w.notes(parent); len(n) != 1 || !strings.HasPrefix(n[0].title, "New work for ") || n[0].link != "/family/academics?tab=assignments&learner="+strconv.FormatInt(learner, 10) {
		t.Errorf("the parent's note about new work: %v", n)
	}
	for who, id := range map[string]int64{"a learner outside the class": outside, "a parent the school hasn't approved": stranger, "the teacher": teacher} {
		if n := w.notes(id); len(n) != 0 {
			t.Errorf("%s was told: %v", who, n)
		}
	}

	code, sub := w.call(learner, http.MethodPost, submissionsURL, map[string]any{"assessment": idOf(a), "answers_data": map[string]any{"essay": "Done"}})
	if code != http.StatusCreated {
		t.Fatalf("submit: %d %v", code, sub)
	}
	// The teacher who set it is told it is in (audit D-25).
	marking := "/teach/grading/" + strconv.FormatInt(idOf(a), 10)
	if n := w.notes(teacher); len(n) != 1 || n[0].title != "Handed in: Reach" || n[0].link != marking || !strings.HasSuffix(n[0].body, " handed in this work.") {
		t.Errorf("the teacher's note about the hand-in: %v", n)
	}
	mark := func(score, reason string) {
		t.Helper()
		if code, out := w.call(teacher, http.MethodPost, gradesURL, map[string]any{"submission": idOf(sub), "score": score, "teacher_feedback": "Good", "reason": reason}); code >= 300 {
			t.Fatalf("mark: %d %v", code, out)
		}
	}
	mark("7.5", "")
	mark("7.5", "") // the same mark again tells nobody
	if n := w.notes(learner); len(n) != 2 || n[1] != (note{"Marked: Reach", "You got 7.5 out of 10.", work + "/feedback"}) {
		t.Fatalf("the learner's note about the mark: %v", n)
	}
	if n := w.notes(parent); len(n) != 2 || !strings.Contains(n[1].title, "work is marked: Reach") || n[1].link != "/family/academics?tab=grades&learner="+strconv.FormatInt(learner, 10) {
		t.Errorf("the parent's note about the mark: %v", n)
	}
	if code, out := w.call(teacher, http.MethodPost, gradesURL, map[string]any{"submission": idOf(sub), "score": "8"}); code != http.StatusBadRequest || out["code"] != "reason" {
		t.Errorf("a mark changed with no reason: %d %v", code, out)
	}
	mark("8", "Question 4 is right.")
	if n := w.notes(learner); len(n) != 3 || n[2].title != "Mark changed: Reach" || n[2].body != "You got 8 out of 10. Why it changed: Question 4 is right." {
		t.Errorf("a changed mark: %v", n)
	}
}
