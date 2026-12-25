package mastery

import (
	"context"
	"fmt"
	"net/http"
	"testing"
)

// A topic whose required work isn't all published has no mastery score, but a teacher may already have marked its
// outcomes. The support case is then about the outcome that was missed, not the first topic nobody has touched, and the
// parent's month names it as where help at home counts.
func TestAnOutcomeMarkedAndMissedIsWhatTheReportsAreAbout(t *testing.T) {
	iw := newIntelWorld(t)
	ctx := context.Background()
	exec := func(q string, args ...any) {
		t.Helper()
		if _, err := iw.w.Pool.Exec(ctx, q, args...); err != nil {
			t.Fatalf("%s: %v", q, err)
		}
	}
	exec(`UPDATE learner_skill_mastery SET weighted_mastery_score = NULL, status = 'mastery_evidence_incomplete' WHERE learner_id = $1`, iw.learner)
	outcome := func(words string) int64 {
		t.Helper()
		var id int64
		if err := iw.w.Pool.QueryRow(ctx, `INSERT INTO curriculum_topiccompetency (description, topic_id, curriculum_version_id)
			SELECT $1, $2, e.curriculum_version_id FROM exercises e WHERE e.topic_id = $2 LIMIT 1 RETURNING id`, words, iw.topics[1]).Scan(&id); err != nil {
			t.Fatal(err)
		}
		return id
	}
	missed, shown := outcome("Work out average speed."), outcome("Read a distance-time graph.")
	t.Cleanup(func() {
		_, _ = iw.w.Pool.Exec(context.Background(), `DELETE FROM competency_evidence WHERE learner_id = $1`, iw.learner)
		_, _ = iw.w.Pool.Exec(context.Background(), `DELETE FROM curriculum_topiccompetency WHERE id = ANY($1)`, []int64{missed, shown})
	})
	level := func(outcome int64, level string, source int) {
		t.Helper()
		exec(`INSERT INTO competency_evidence (learner_id, competency_id, level, source_kind, source_id, verified_by, recorded_at)
			VALUES ($1, $2, $3, 'assignment', $4, $5, now())`, iw.learner, outcome, level, source, iw.teacher)
	}
	level(missed, "developing", 1)
	level(shown, "demonstrating", 1)

	report := func(user int64, path string) map[string]any {
		t.Helper()
		code, body := iw.w.Call(user, http.MethodGet, path, nil)
		if code != http.StatusOK {
			t.Fatalf("%s = %d %v", path, code, body)
		}
		return body
	}
	about := func() any {
		return report(iw.teacher, fmt.Sprintf("/api/v1/teacher/learners/%d/intelligence/", iw.learner))["topic_name"]
	}
	support := func() []any {
		list, _ := report(iw.parent, fmt.Sprintf("/api/v1/parent/children/%d/monthly-report/", iw.learner))["support"].([]any)
		return list
	}
	if got := about(); got != "Motion" {
		t.Errorf("the support case is about %v, want the topic with the missed outcome", got)
	}
	got := support()
	if len(got) != 1 || got[0].(map[string]any)["topic"] != "Work out average speed." || got[0].(map[string]any)["subject"] != iw.subjectName {
		t.Errorf("where help at home counts = %v", got)
	}

	// Once shown in later work it is no longer named to either of them.
	level(missed, "demonstrating", 2)
	if got := support(); len(got) != 0 {
		t.Errorf("after the outcome was shown, the parent still reads %v", got)
	}
	if got := about(); got != "Measurement" {
		t.Errorf("after the outcome was shown, the case is about %v", got)
	}

	// The week, the month and the term count the same two outcomes (the audit's F02).
	week := report(iw.parent, fmt.Sprintf("/api/v1/parent/children/%d/intelligence/", iw.learner))["weekly_report"].(map[string]any)
	if got := number(t, week["achievements"].(map[string]any), "new_skills_mastered"); got != 2 {
		t.Errorf("the week counts %v new skills, want the two the teacher marked", got)
	}
	month, _ := report(iw.parent, fmt.Sprintf("/api/v1/parent/children/%d/monthly-report/", iw.learner))["mastered"].([]any)
	if len(month) != 2 {
		t.Errorf("the month names %v, want the same two", month)
	}
}
