package teachergrading

import (
	"fmt"
	"net/http"
	"strings"
	"testing"
)

// handInAgain is another answer to the work, kept as the Assignment Workspace keeps it, and the one the teacher marks.
func (m markWorld) handInAgain(sub, learner int64, content, at string) {
	m.T.Helper()
	m.id(`WITH kept AS (INSERT INTO learner_work_submissions (learner_user_id, assignment_ref, content, submitted_at) VALUES ($1, $2, $3::jsonb, now() + $4::interval) RETURNING submitted_at)
		UPDATE assessments_submission SET answers_data = $3::jsonb, submitted_at = (SELECT submitted_at FROM kept) WHERE id = $5 RETURNING id`,
		learner, fmt.Sprint(m.work), content, at, sub)
}

func TestTheTeacherReadsEveryAttemptAndWhatWasPlanned(t *testing.T) {
	m := newMarkWorld(t)
	learner := m.learners[0]
	m.id(`INSERT INTO learner_assignment_briefs (learner_user_id, assessment_id, ref_key, title) VALUES ($1, $2, $3, 'Fractions') RETURNING id`, learner, m.work, fmt.Sprint(m.work))
	m.id(`UPDATE assessments_assessment SET due_at = now() - interval '2 days' WHERE id = $1 RETURNING id`, m.work)
	m.handInAgain(m.subs[0], learner, `{"text":"20%","solution":"20%","plan":"Divide by the cost."}`, "-3 days")
	m.handInAgain(m.subs[0], learner, `{"text":"25%","solution":"25%","understanding":"Find the profit."}`, "-1 day")

	attempts, _ := m.row(m.subs[0])["attempts"].([]any)
	if len(attempts) != 2 {
		t.Fatalf("attempts = %v", attempts)
	}
	first, second := attempts[0].(map[string]any), attempts[1].(map[string]any)
	if first["number"] != 1.0 || first["solution"] != "20%" || first["plan"] != "Divide by the cost." || first["late_seconds"] != 0.0 {
		t.Errorf("the first attempt = %v", first)
	}
	if second["number"] != 2.0 || second["solution"] != "25%" || second["understanding"] != "Find the profit." || second["late_seconds"].(float64) < 80_000 {
		t.Errorf("the second attempt = %v", second)
	}
	// Work with no kept hand-ins of its own is one attempt: the one the teacher marks.
	if alone, _ := m.row(m.subs[1])["attempts"].([]any); len(alone) != 1 || alone[0].(map[string]any)["late_seconds"].(float64) < 170_000 {
		t.Errorf("work handed in once = %v", alone)
	}
}

func TestAMarkTheLearnerHasChangesOnlyWithAReason(t *testing.T) {
	m := newMarkWorld(t)
	sub, learner := m.subs[0], m.learners[0]
	parent := m.Person("parent", "", 0)
	m.LinkParent(parent, learner, "approved")
	m.mark(sub, map[string]any{"score": 12, "feedback": "Good."})
	if code, out := m.mark(sub, map[string]any{"score": 14, "feedback": "Good.", "reason": "  "}); code != http.StatusBadRequest || out["code"] != "reason" {
		t.Fatalf("a change with no reason = %d %v", code, out)
	}
	if n := m.id(`SELECT score::int FROM grading_graderecord WHERE submission_id = $1`, sub); n != 12 {
		t.Errorf("score = %d, want 12", n)
	}
	if code, out := m.mark(sub, map[string]any{"score": 12, "feedback": "Good. Check line 3."}); code != http.StatusOK {
		t.Errorf("a new comment with the same mark = %d %v", code, out)
	}
	if code, out := m.mark(sub, map[string]any{"score": 14, "feedback": "Good.", "reason": "I missed the second method."}); code != http.StatusOK {
		t.Fatalf("a change with a reason = %d %v", code, out)
	}
	for _, reader := range []int64{learner, parent} {
		var body string
		if err := m.Pool.QueryRow(t.Context(), `SELECT body FROM inbox_notifications WHERE user_id = $1 AND kind = 'grade' ORDER BY id DESC LIMIT 1`, reader).Scan(&body); err != nil {
			t.Fatal(err)
		}
		if !strings.HasSuffix(body, "14 out of 20. Why it changed: I missed the second method.") {
			t.Errorf("person %d reads %q", reader, body)
		}
	}
}
