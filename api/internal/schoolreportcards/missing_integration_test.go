package schoolreportcards_test

import (
	"context"
	"fmt"
	"net/http"
	"strings"
	"testing"
	"time"
)

// The audit's C03: a practical the school required has no assessment. The official card names it, for good.
func TestAnOfficialCardNamesAPracticalThatWasNeverAssessed(t *testing.T) {
	s := setup(t)
	rubric := scalar[int64](t, s.World, `INSERT INTO assessment_rubrics (title, origin, institution_id) VALUES ('Practical rubric', 'school_formative', $1) RETURNING id`, s.school)
	t.Cleanup(func() {
		ctx := context.Background()
		if _, err := s.Pool.Exec(ctx, `DELETE FROM learning_activities WHERE institution_id = $1`, s.school); err != nil {
			t.Errorf("cleanup: %v", err)
		}
		if _, err := s.Pool.Exec(ctx, `DELETE FROM assessment_rubrics WHERE id = $1`, rubric); err != nil {
			t.Errorf("cleanup: %v", err)
		}
	})
	set := func(kind, title string, due time.Time) int64 {
		return scalar[int64](t, s.World, `INSERT INTO learning_activities (kind, title, curriculum_version_id, class_level_id, subject_id, rubric_id, origin,
			  institution_id, status, published_at, created_by, audience, audience_class_id, due_at)
			SELECT $1, $2, (SELECT min(id) FROM curriculum_curriculumversion), class_level_id, $3, $4, 'school', institution_id, 'published', now(), $5, 'class', id, $6
			FROM classes_class WHERE id = $7 RETURNING id`, kind, title, s.maths, rubric, s.mathsTeacher, due, s.class)
	}
	assess := func(activity, learner int64, outcome string) {
		t.Helper()
		attempt := scalar[int64](t, s.World, `INSERT INTO activity_attempts (activity_id, learner_id, status, submitted_at, submissions) VALUES ($1, $2, $3, now(), 1) RETURNING id`,
			activity, learner, outcome)
		if _, err := s.Pool.Exec(t.Context(), `INSERT INTO activity_assessments (attempt_id, assessor_id, outcome, feedback) VALUES ($1, $2, $3, 'Seen.')`,
			attempt, s.mathsTeacher, outcome); err != nil {
			t.Fatal(err)
		}
	}
	yesterday := time.Now().Add(-24 * time.Hour)
	measuring := set("practical", "Measuring the school garden", yesterday)
	set("integration", "Sharing water", yesterday)                         // an activity is no practical
	set("practical", "Next term's weighing", time.Now().AddDate(0, 6, 0))  // due after the term
	set("practical", "Last term's weighing", time.Now().AddDate(0, -6, 0)) // due before it
	assess(measuring, s.amy, "assessed")
	assess(measuring, s.ben, "returned")

	for _, m := range [][3]any{{s.maths, s.amy, 92.0}, {s.eng, s.amy, 84.0}, {s.maths, s.ben, 60.0}, {s.eng, s.ben, 70.0}} {
		s.mark(t, m[0].(int64), m[1].(int64), m[2].(float64))
	}
	missing := func(learner int64) string {
		return fmt.Sprint(s.card(t, s.head, learner, http.StatusOK)["not_assessed"])
	}
	if got := missing(s.amy); got != "[]" {
		t.Errorf("Amy's practical was assessed: %s", got)
	}
	if got := missing(s.ben); !strings.Contains(got, "Measuring the school garden (Mathematics") || strings.Contains(got, "weighing") || strings.Contains(got, "water") {
		t.Errorf("Ben's was only returned: %s", got)
	}

	s.signOff(t, s.head, "moderation", http.StatusOK)
	s.signOff(t, s.classTeacher, "class_teacher", http.StatusOK)
	s.signOff(t, s.head, "head_teacher", http.StatusOK)
	s.call(t, s.head, http.MethodPost, "publish/", map[string]any{"term": s.term, "class": s.class}, http.StatusOK)
	id, _ := s.card(t, s.head, s.ben, http.StatusOK)["verification"].(string)
	if _, err := s.Pool.Exec(t.Context(), `UPDATE learning_activities SET status = 'archived' WHERE id = $1`, measuring); err != nil {
		t.Fatal(err)
	}
	if got := missing(s.ben); !strings.Contains(got, "Measuring the school garden") {
		t.Errorf("taking the practical away later doesn't complete a card already signed: %s", got)
	}
	code, check := s.Call(0, http.MethodGet, "/api/v1/verify/report-cards/"+id+"/", nil)
	if code != http.StatusOK || check["valid"] != true || !strings.Contains(fmt.Sprint(check["not_assessed"]), "Measuring the school garden") {
		t.Errorf("whoever checks the card reads it too: %d %v", code, check)
	}
}
