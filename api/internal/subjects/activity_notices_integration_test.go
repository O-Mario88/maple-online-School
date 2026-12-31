package subjects

import (
	"fmt"
	"net/http"
	"slices"
	"strings"
	"testing"
)

type sentNote struct{ Title, Body, Link string }

// notesOf is a person's notices about marked work, oldest first.
func (aw activityWorld) notesOf(t *testing.T, user int64) []sentNote {
	t.Helper()
	rows, err := aw.w.Pool.Query(t.Context(), `SELECT title, body, link FROM inbox_notifications WHERE user_id = $1 AND kind = 'grade' ORDER BY id`, user)
	if err != nil {
		t.Fatalf("notices: %v", err)
	}
	defer rows.Close()
	var out []sentNote
	for rows.Next() {
		var n sentNote
		if err := rows.Scan(&n.Title, &n.Body, &n.Link); err != nil {
			t.Fatalf("a notice: %v", err)
		}
		out = append(out, n)
	}
	if err := rows.Err(); err != nil {
		t.Fatalf("notices: %v", err)
	}
	return out
}

func begins(notes []sentNote, titles ...string) bool {
	return slices.EqualFunc(notes, titles, func(n sentNote, title string) bool { return strings.HasPrefix(n.Title, title) })
}

// The learner and their approved parents are told when an Activity of Integration is returned, assessed and
// corrected (audit F-33). A refused assessment tells nobody, and no notice carries a level or the teacher's reason.
func TestTheLearnerAndTheirParentsAreToldWhenAnActivityIsAssessed(t *testing.T) {
	aw := newActivityWorld(t)
	parent, stranger := aw.w.Person("parent", "", 0), aw.w.Person("parent", "", 0)
	aw.w.LinkParent(parent, aw.learner, "approved")
	aw.w.LinkParent(stranger, aw.learner, "pending")
	attempt, withOutcome, without := aw.handedIn(t)
	activity := aw.scalar(`SELECT activity_id FROM activity_attempts WHERE id = $1`, attempt)
	criteria := []map[string]any{{"criterion_id": withOutcome, "level": "developing", "marks": 6}, {"criterion_id": without, "level": "developing"}}
	send := func(rest string, body map[string]any) int {
		code, _ := aw.staff(aw.teacher2, http.MethodPost, fmt.Sprintf("attempts/%d/assessment/%s", attempt, rest), body)
		return code
	}

	if code := send("", map[string]any{"outcome": "assessed", "criteria": []any{}}); code != http.StatusBadRequest {
		t.Fatalf("an assessment with no levels = %d", code)
	}
	if n := aw.notesOf(t, aw.learner); len(n) != 0 {
		t.Fatalf("a refused assessment sent %v", n)
	}
	if code := send("", map[string]any{"outcome": "returned", "feedback": "Show the total first.", "criteria": criteria}); code != http.StatusCreated {
		t.Fatalf("return = %d", code)
	}
	if code, body := aw.learnerCall(http.MethodPost, fmt.Sprintf("activities/%d/attempt/submit/", activity), nil); code != http.StatusOK {
		t.Fatalf("hand in again = %d %v", code, body)
	}
	if code := send("", map[string]any{"outcome": "assessed", "feedback": "A fair plan.", "criteria": criteria}); code != http.StatusCreated {
		t.Fatalf("assess = %d", code)
	}
	if code := send("correction/", map[string]any{"reason": "Marks were added up wrongly.", "feedback": "A fair plan.", "criteria": criteria}); code != http.StatusCreated {
		t.Fatalf("correct = %d", code)
	}

	learner, parents := aw.notesOf(t, aw.learner), aw.notesOf(t, parent)
	// A learner who has left the class still gets a notice, which opens the subject itself.
	aw.exec(`UPDATE classes_classenrollment SET status = 'removed' WHERE student_id = $1`, aw.learner)
	if code := send("correction/", map[string]any{"reason": "The second line was missed.", "feedback": "A fair plan.", "criteria": criteria}); code != http.StatusCreated {
		t.Fatalf("correct again = %d", code)
	}
	if n := aw.notesOf(t, aw.learner); len(n) != 4 || !strings.Contains(n[3].Link, fmt.Sprintf("/subject-%d/", aw.maths)) {
		t.Errorf("after leaving the class the learner was told %v", n)
	}
	if !begins(learner, "Returned to improve: ", "Assessed: ", "Assessment changed: ") {
		t.Errorf("the learner was told %v", learner)
	}
	if len(parents) != 3 {
		t.Errorf("the parent was told %v", parents)
	}
	if n := aw.notesOf(t, stranger); len(n) != 0 {
		t.Errorf("a parent who isn't approved was told %v", n)
	}
	for _, n := range learner {
		if !strings.HasPrefix(n.Link, "/learn/") || !strings.Contains(n.Link, fmt.Sprintf("class-%d", aw.class)) || !strings.Contains(n.Link, fmt.Sprint(activity)) {
			t.Errorf("the learner's notice opens %s", n.Link)
		}
	}
	for _, n := range parents {
		if n.Link != fmt.Sprintf("/family/academics?tab=skill-tree&learner=%d", aw.learner) {
			t.Errorf("the parent's notice opens %s", n.Link)
		}
	}
	for _, n := range slices.Concat(learner, parents) {
		if strings.Contains(n.Title+n.Body, "eveloping") || strings.Contains(n.Body, "added up") {
			t.Errorf("a notice says too much: %v", n)
		}
	}
}
