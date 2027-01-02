package studyrecs

import (
	"context"
	"net/http"
	"testing"
)

// A topic taught and never marked is no low mark (Edwin's brief of 1 January 2027, "Never treat missing marks as zero"):
// the learner's plan names it until their teacher sets work on it.
func TestATopicTaughtWithNoWorkSetIsNamedAsNotAssessedYet(t *testing.T) {
	s := newLoop(t)
	lesson := func(when string) {
		s.run(t, `INSERT INTO lessons_lesson (title, access_mode, scheduled_at, published_at, created_at, parent_class_id, topic_id)
			VALUES ('Profit', 'live', now() + $1::interval, now(), now(), $2, $3)`, when, s.class, s.topic)
	}
	names := func(learner int64) []string {
		code, out := s.w.Call(learner, http.MethodGet, "/api/v1/learner/study-recommendations/", nil)
		if code != http.StatusOK {
			t.Fatalf("the plan answers %d: %v", code, out)
		}
		topics := []string{}
		for _, x := range out["not_assessed"].([]any) {
			topics = append(topics, x.(map[string]any)["topic"].(string))
		}
		return topics
	}
	const topic = "Profit and loss (study test)"

	lesson("2 days")
	if got := names(s.learner); len(got) != 0 {
		t.Errorf("a topic not taught yet is not named: %v", got)
	}
	lesson("-2 days")
	if got := names(s.learner); len(got) != 1 || got[0] != topic {
		t.Errorf("a topic taught, with no work set on it: %v", got)
	}
	if got := names(s.stranger); len(got) != 0 {
		t.Errorf("only their own classes' topics: %v", got)
	}

	draft := s.id(t, `INSERT INTO assessments_assessment (type, source, max_score, created_at, created_by_id, instructions, is_published, title, topic_id)
		VALUES ('assignment', 'teacher', 20, now(), $1, 'x', false, 'Profit at the market', $2) RETURNING id`, s.teacher, s.topic)
	s.run(t, `INSERT INTO assessment_classes (assessment_id, class_id) VALUES ($1, $2)`, draft, s.class)
	if got := names(s.learner); len(got) != 1 {
		t.Errorf("a teacher's draft is not work set: %v", got)
	}
	s.run(t, `UPDATE assessments_assessment SET is_published = true WHERE id = $1`, draft)
	if got := names(s.learner); len(got) != 0 {
		t.Errorf("once work is set, the topic is not named: %v", got)
	}
}

func TestATopicMarkedThroughItsOutcomesIsAssessed(t *testing.T) {
	s := newLoop(t)
	s.run(t, `INSERT INTO lessons_lesson (title, access_mode, scheduled_at, published_at, created_at, parent_class_id, topic_id)
		VALUES ('Profit', 'live', now() - interval '3 days', now(), now(), $1, $2)`, s.class, s.topic)
	s.marked(t, s.learner, s.profit, "developing", "Market day", -1)
	code, out := s.w.Call(s.learner, http.MethodGet, "/api/v1/learner/study-recommendations/", nil)
	if code != http.StatusOK || len(out["not_assessed"].([]any)) != 0 {
		t.Errorf("marked work on one of its outcomes assesses the topic: %d %v", code, out["not_assessed"])
	}
}

// Lessons planned in the app carry no topic; the teacher's scheme of work says what each week taught.
func TestAWeekReflectedOnInTheSchemeOfWorkIsTaught(t *testing.T) {
	s := newLoop(t)
	subject := s.id(t, `SELECT subject_id FROM curriculum_topic WHERE id = $1`, s.topic)
	offered := s.id(t, `INSERT INTO institutions_institutionsubject (is_offered, institution_id, subject_id) VALUES (true, $1, $2)
		ON CONFLICT (institution_id, subject_id) DO UPDATE SET is_offered = true RETURNING id`, s.school, subject)
	s.run(t, `UPDATE classes_class SET institution_subject_id = $2 WHERE id = $1`, s.class, offered)
	t.Cleanup(func() {
		ctx := context.Background()
		_, _ = s.w.Pool.Exec(ctx, `UPDATE classes_class SET institution_subject_id = NULL WHERE id = $1`, s.class)
		_, _ = s.w.Pool.Exec(ctx, `DELETE FROM schemes_of_work WHERE institution_id = $1`, s.school)
		_, _ = s.w.Pool.Exec(ctx, `DELETE FROM institutions_institutionsubject WHERE id = $1`, offered)
	})
	year := s.id(t, `INSERT INTO school_academic_years (institution_id, name, start_date, end_date) VALUES ($1, '2027', '2027-01-01', '2027-12-31') RETURNING id`, s.school)
	term := s.id(t, `INSERT INTO scheduling_academicterm (name, start_date, end_date, is_active, institution_id, academic_year_id) VALUES ('Term 1', '2027-01-01', '2027-04-01', true, $1, $2) RETURNING id`, s.school, year)
	scheme := s.id(t, `INSERT INTO schemes_of_work (institution_id, term_id, class_level_id, subject_id, author_id) VALUES ($1, $2, $3, $4, $5) RETURNING id`, s.school, term, s.level, subject, s.teacher)
	week := s.id(t, `INSERT INTO scheme_entries (scheme_id, position, week, topic_id) VALUES ($1, 1, 1, $2) RETURNING id`, scheme, s.topic)
	said := func() int {
		_, out := s.w.Call(s.learner, http.MethodGet, "/api/v1/learner/study-recommendations/", nil)
		return len(out["not_assessed"].([]any))
	}
	if n := said(); n != 0 {
		t.Errorf("a week only planned is not taught: %d topics", n)
	}
	s.run(t, `UPDATE scheme_entries SET reflection = 'Most could work out a profit.' WHERE id = $1`, week)
	if n := said(); n != 1 {
		t.Errorf("a week reflected on is taught: %d topics", n)
	}
}
