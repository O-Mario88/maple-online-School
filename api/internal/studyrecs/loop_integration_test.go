package studyrecs

import (
	"context"
	"fmt"
	"net/http"
	"strings"
	"testing"

	"github.com/jackc/pgx/v5"
)

// loopWorld is a study world whose learner has marked work on two outcomes of one topic.
type loopWorld struct {
	world
	class, level, topic, version int64
	profit, percent              int64
}

func (s world) id(t *testing.T, q string, args ...any) int64 {
	t.Helper()
	var id int64
	if err := s.w.Pool.QueryRow(context.Background(), q, args...).Scan(&id); err != nil {
		t.Fatalf("fixture: %v\n%s", err, q)
	}
	return id
}

func (s world) run(t *testing.T, q string, args ...any) {
	t.Helper()
	if _, err := s.w.Pool.Exec(context.Background(), q, args...); err != nil {
		t.Fatalf("fixture: %v\n%s", err, q)
	}
}

func newLoop(t *testing.T) loopWorld {
	s := loopWorld{world: newWorld(t)}
	s.class = s.id(t, `SELECT id FROM classes_class WHERE teacher_id = $1`, s.teacher)
	s.level = s.id(t, `SELECT class_level_id FROM classes_class WHERE id = $1`, s.class)
	// Its own topic: a new database has none for the class's level.
	s.topic = s.id(t, `INSERT INTO curriculum_topic (name, "order", class_level_id, subject_id)
		SELECT 'Profit and loss (study test)', 990, $1, id FROM curriculum_subject ORDER BY id LIMIT 1 RETURNING id`, s.level)
	s.version = s.id(t, `SELECT id FROM curriculum_curriculumversion ORDER BY id LIMIT 1`)
	outcome := func(words string) int64 {
		return s.id(t, `INSERT INTO curriculum_topiccompetency (description, topic_id, curriculum_version_id) VALUES ($1, $2, $3) RETURNING id`, words, s.topic, s.version)
	}
	s.profit, s.percent = outcome("Work out the profit of a small business."), outcome("Express profit as a percentage of the cost.")
	t.Cleanup(func() {
		ctx := context.Background()
		_, _ = s.w.Pool.Exec(ctx, `DELETE FROM study_recommendations WHERE author_id = ANY($1)`, []int64{s.teacher, s.other})
		_, _ = s.w.Pool.Exec(ctx, `DELETE FROM curriculum_topiccompetency WHERE id = ANY($1)`, []int64{s.profit, s.percent})
		_, _ = s.w.Pool.Exec(ctx, `DELETE FROM curriculum_topic WHERE id = $1`, s.topic)
	})
	return s
}

// marked is the learner's work on an outcome, handed in days ago (before now when negative), marked at a level.
func (s loopWorld) marked(t *testing.T, learner, outcome int64, level, title string, days int) (submission int64) {
	t.Helper()
	work := s.id(t, `INSERT INTO assessments_assessment (type, source, max_score, created_at, created_by_id, instructions, is_published, title)
		VALUES ('assignment', 'teacher', 20, now(), $1, 'x', true, $2) RETURNING id`, s.teacher, title)
	s.run(t, `INSERT INTO assessment_classes (assessment_id, class_id) VALUES ($1, $2)`, work, s.class)
	submission = s.id(t, `INSERT INTO assessments_submission (status, submitted_at, answers_data, assessment_id, student_id)
		VALUES ('graded', now() + make_interval(days => $3), '{}', $1, $2) RETURNING id`, work, learner, days)
	s.give(t, submission, learner, outcome, level, days)
	return submission
}

// give records the level of a piece of work, in place of any it had.
func (s loopWorld) give(t *testing.T, submission, learner, outcome int64, level string, days int) {
	t.Helper()
	at := `now() + make_interval(days => $5)`
	if n := s.id(t, `SELECT count(*) FROM competency_evidence WHERE source_kind = 'assignment' AND source_id = $1`, submission); n > 0 {
		// A correction stands at the time of the mark it replaces.
		at = `COALESCE((SELECT min(recorded_at) FROM competency_evidence WHERE source_kind = 'assignment' AND source_id = $4), now() + make_interval(days => $5))`
		s.run(t, `UPDATE competency_evidence SET superseded_at = now() WHERE source_kind = 'assignment' AND source_id = $1 AND superseded_at IS NULL`, submission)
	}
	s.run(t, `INSERT INTO competency_evidence (learner_id, competency_id, level, source_kind, source_id, recorded_at)
		VALUES ($1, $2, $3, 'assignment', $4, `+at+`)`, learner, outcome, level, submission, days)
	if err := pgx.BeginFunc(context.Background(), s.w.Pool, func(tx pgx.Tx) error {
		return SettleWork(context.Background(), tx, "assignment", submission)
	}); err != nil {
		t.Fatalf("settle: %v", err)
	}
}

// set publishes study for an outcome and answers its id.
func (s loopWorld) set(t *testing.T, key string, learner, outcome int64, extra map[string]any) int64 {
	t.Helper()
	body := s.rec([]int64{learner}, map[string]any{"competency_id": outcome})
	for k, v := range extra {
		body[k] = v
	}
	code, out := s.publish(t, s.teacher, key, body)
	if code != http.StatusCreated || num(out["recipients"]) != 1 {
		t.Fatalf("publish %s: %d %v", key, code, out)
	}
	return num(out["id"])
}

// back moves a recommendation to days ago, as if time had passed since.
func (s loopWorld) back(t *testing.T, rec int64, days int) {
	t.Helper()
	s.run(t, `UPDATE study_recommendations SET created_at = now() - make_interval(days => $2) WHERE id = $1`, rec, days)
}

// stands is how the recommendation's one learner stands, as its teacher reads it.
func (s loopWorld) stands(t *testing.T, rec int64) map[string]any {
	t.Helper()
	code, out := s.w.Call(s.teacher, http.MethodGet, fmt.Sprintf("%s%d/outcomes/", teacherURL, rec), nil)
	if code != http.StatusOK {
		t.Fatalf("outcomes: %d %v", code, out)
	}
	learners, _ := out["learners"].([]any)
	if len(learners) != 1 {
		t.Fatalf("learners = %v", out)
	}
	return learners[0].(map[string]any)
}

func (s loopWorld) next(t *testing.T, learner int64) map[string]any {
	t.Helper()
	code, plan := s.w.Call(learner, http.MethodGet, learnerURL, nil)
	if code != http.StatusOK {
		t.Fatalf("plan: %d %v", code, plan)
	}
	next, _ := plan["next_action"].(map[string]any)
	return next
}

func (s loopWorld) says(t *testing.T, rec int64, kind string) {
	t.Helper()
	code, out := s.w.Call(s.learner, http.MethodPost, fmt.Sprintf("%s%d/events/", learnerURL, rec), map[string]any{"event_id": fmt.Sprintf("%s-%d", kind, rec), "kind": kind})
	if code != http.StatusCreated {
		t.Fatalf("%s: %d %v", kind, code, out)
	}
}

func TestARecommendationNamesTheOutcomeAndTheWorkItAnswers(t *testing.T) {
	s := newLoop(t)
	s.marked(t, s.learner, s.profit, "demonstrating", "Shop accounts", -3)
	s.marked(t, s.learner, s.percent, "further_practice", "Maize or beans?", -2)
	code, prev := s.w.Call(s.teacher, http.MethodPost, teacherURL+"preview/", s.rec([]int64{s.learner}, map[string]any{"competency_id": s.percent}))
	if code != http.StatusOK || len(prev["eligible"].([]any)) != 1 {
		t.Fatalf("preview: %d %v", code, prev)
	}
	who := prev["eligible"].([]any)[0].(map[string]any)
	if who["before"] != "further_practice" || who["answers"] != "Maize or beans?" {
		t.Errorf("the preview tells the level and the work it answers: %v", who)
	}
	// Support is for a gap: an outcome the learner already shows is consolidated or stretched, never supported again.
	code, prev = s.w.Call(s.teacher, http.MethodPost, teacherURL+"preview/", s.rec([]int64{s.learner}, map[string]any{"competency_id": s.profit}))
	if code != http.StatusOK || len(prev["eligible"].([]any)) != 0 || prev["excluded"].([]any)[0].(map[string]any)["reason"] != alreadySecure {
		t.Errorf("support for an outcome already shown: %d %v", code, prev)
	}
	rec := s.set(t, "names", s.learner, s.percent, nil)
	next := s.next(t, s.learner)
	if next["outcome"] != "Express profit as a percentage of the cost." || next["answers"] != "Maize or beans?" {
		t.Errorf("the learner's plan names the outcome and the work: %v", next)
	}
	if why, _ := next["why"].(string); !strings.Contains(why, "Maize or beans?") || !strings.Contains(why, "Sign error when expanding a minus") {
		t.Errorf("why = %q", why)
	}
	if got := s.stands(t, rec); got["before"] != "further_practice" || got["answers"] != "Maize or beans?" || got["state"] != "assigned" {
		t.Errorf("the teacher reads the same: %v", got)
	}
	challenge := map[string]any{"competency_id": s.profit, "purpose": "challenge", "resource": map[string]any{"kind": "library_item", "content_item": s.item, "pages": "30"}}
	code, prev = s.w.Call(s.teacher, http.MethodPost, teacherURL+"preview/", s.rec([]int64{s.classmate}, challenge))
	if code != http.StatusOK || len(prev["eligible"].([]any)) != 1 {
		t.Errorf("a challenge: %d %v", code, prev)
	}
	if code, _ := s.publish(t, s.teacher, "nowhere", s.rec([]int64{s.learner}, map[string]any{"competency_id": 987654321})); code != http.StatusBadRequest {
		t.Errorf("an outcome that doesn't exist: %d", code)
	}
}

func TestTheNextFreshMarkedWorkShowsWhetherAStudyHelped(t *testing.T) {
	s := newLoop(t)
	s.marked(t, s.learner, s.percent, "further_practice", "Maize or beans?", -30)
	rec := s.set(t, "loop", s.learner, s.percent, nil)
	if _, _, link := s.lastNote(t, s.learner, "study"); link != "/learn/plan?tab=recs" {
		t.Errorf("the notice opens where the study stands: %q", link)
	}
	s.back(t, rec, 20)
	s.says(t, rec, "finished")
	// Finishing closes nothing, and neither does work on another outcome, by another learner, or done beforehand.
	s.marked(t, s.learner, s.profit, "demonstrating", "Another outcome", -10)
	s.marked(t, s.classmate, s.percent, "demonstrating", "A classmate's", -10)
	s.marked(t, s.learner, s.percent, "demonstrating", "Handed in before the study was set", -25)
	if got := s.stands(t, rec); got["state"] != "awaiting_marking" || got["result"] != "" {
		t.Fatalf("still waiting for its check: %v", got)
	}
	if next := s.next(t, s.learner); next != nil {
		t.Errorf("the learner has done their part, so it is not asked of them again: %v", next)
	}
	check := s.marked(t, s.learner, s.percent, "demonstrating", "Exercise books", -12)
	got := s.stands(t, rec)
	if got["state"] != "reassessed" || got["result"] != "improved" || got["checked_by"] != "Exercise books" || got["next_check_on"] == "" {
		t.Fatalf("the check passed: %v", got)
	}
	if next := s.next(t, s.learner); next != nil {
		t.Errorf("study that has been checked is no longer a next step: %v", next)
	}
	if code, out := s.w.Call(s.parent, http.MethodGet, fmt.Sprintf("/api/v1/parent/children/%d/study-support/", s.learner), nil); code != http.StatusOK || len(out["results"].([]any)) != 0 {
		t.Errorf("nor is it something for the parent to help with: %d %v", code, out)
	}
	s.marked(t, s.learner, s.percent, "demonstrating", "Market day", -2)
	if got := s.stands(t, rec); got["state"] != "retained" || got["kept_by"] != "Market day" {
		t.Fatalf("shown again ten days later: %v", got)
	}
	// The check's mark was wrong, so what rested on it is worked out again.
	s.give(t, check, s.learner, s.percent, "developing", 0)
	if got := s.stands(t, rec); got["state"] != "reassessed" || got["result"] != "improved" || got["next_check_on"] != "" {
		t.Errorf("after the check's correction: %v", got)
	}
}

func TestACorrectedMarkWithdrawsStudyItNoLongerCallsFor(t *testing.T) {
	s := newLoop(t)
	work := s.marked(t, s.learner, s.percent, "further_practice", "Maize or beans?", -3)
	rec := s.set(t, "wrong", s.learner, s.percent, nil)
	s.says(t, rec, "opened")
	s.give(t, work, s.learner, s.percent, "demonstrating", 0)
	if got := s.stands(t, rec); got["state"] != "removed" || got["removed_because"] != "mark_corrected" {
		t.Fatalf("the gap was a marking mistake: %v", got)
	}
	if next := s.next(t, s.learner); next != nil {
		t.Errorf("the learner is no longer asked to do it: %v", next)
	}
	// The correction is itself put right: the study stands again, where the learner had got to.
	s.give(t, work, s.learner, s.percent, "further_practice", 0)
	if got := s.stands(t, rec); got["state"] != "started" || got["removed_because"] != "" {
		t.Errorf("the study stands again: %v", got)
	}
	// Doing the same work again and doing it better is practice, not a mistake put right.
	s.run(t, `UPDATE assessments_submission SET submitted_at = now() + interval '1 minute' WHERE id = $1`, work)
	s.give(t, work, s.learner, s.percent, "demonstrating", 0)
	if got := s.stands(t, rec); got["state"] != "started" {
		t.Errorf("the same work handed in again neither checks nor withdraws the study: %v", got)
	}
}

func TestTwoRoundsThatDidNotHelpGoToTheTeacherForAChangedPlan(t *testing.T) {
	s := newLoop(t)
	s.marked(t, s.learner, s.percent, "further_practice", "Maize or beans?", -30)
	one := s.set(t, "one", s.learner, s.percent, nil)
	s.back(t, one, 28)
	s.marked(t, s.learner, s.percent, "further_practice", "Exercise books", -20)
	told := s.w.Notes(s.teacher, "study")
	if got := s.stands(t, one); got["result"] != "unchanged" || got["conference"] != false {
		t.Fatalf("one round: %v", got)
	}
	two := s.set(t, "two", s.learner, s.percent, nil)
	s.back(t, two, 18)
	last := s.marked(t, s.learner, s.percent, "developing", "Market day", -10)
	if got := s.stands(t, two); got["result"] != "improved" || got["conference"] != true {
		t.Fatalf("a second round short of the outcome: %v", got)
	}
	if n := s.w.Notes(s.teacher, "study"); n != told+1 {
		t.Errorf("the teacher is asked to talk with the learner, once: %d after %d", n, told)
	}
	s.give(t, last, s.learner, s.percent, "developing", 0)
	if n := s.w.Notes(s.teacher, "study"); n != told+1 {
		t.Errorf("told again of the same round: %d", n)
	}
	// The third round changes the plan: not the book that has already failed twice.
	code, prev := s.w.Call(s.teacher, http.MethodPost, teacherURL+"preview/", s.rec([]int64{s.learner}, map[string]any{"competency_id": s.percent}))
	if code != http.StatusOK || len(prev["eligible"].([]any)) != 0 || prev["excluded"].([]any)[0].(map[string]any)["reason"] != alreadyTried {
		t.Errorf("the same book a third time: %d %v", code, prev)
	}
}

func TestACheckNamedInAdvanceIsTheOneThatCounts(t *testing.T) {
	s := newLoop(t)
	s.marked(t, s.learner, s.percent, "further_practice", "Maize or beans?", -30)
	exit := s.id(t, `INSERT INTO assessments_assessment (type, source, max_score, created_at, created_by_id, instructions, is_published, title)
		VALUES ('assignment', 'teacher', 20, now(), $1, 'x', true, 'Fresh check') RETURNING id`, s.teacher)
	s.run(t, `INSERT INTO assessment_classes (assessment_id, class_id) VALUES ($1, $2)`, exit, s.class)
	named := map[string]any{"check": fmt.Sprintf("assignment:%d", exit)}
	if code, _ := s.publish(t, s.teacher, "off", s.rec([]int64{s.learner}, map[string]any{"competency_id": s.percent, "check": named["check"]})); code != http.StatusBadRequest {
		t.Errorf("a check that doesn't assess the outcome: %d", code)
	}
	s.run(t, `INSERT INTO assessment_outcomes (assessment_id, competency_id) VALUES ($1, $2)`, exit, s.percent)
	rec := s.set(t, "named", s.learner, s.percent, named)
	s.back(t, rec, 20)
	if check, _ := s.next(t, s.learner)["check"].(map[string]any); check["title"] != "Fresh check" {
		t.Errorf("the plan names its check: %v", check)
	}
	s.marked(t, s.learner, s.percent, "developing", "Something else", -10)
	if got := s.stands(t, rec); got["state"] != "assigned" {
		t.Errorf("other work isn't the check: %v", got)
	}
	done := s.id(t, `INSERT INTO assessments_submission (status, submitted_at, answers_data, assessment_id, student_id)
		VALUES ('graded', now() - interval '5 days', '{}', $1, $2) RETURNING id`, exit, s.learner)
	s.give(t, done, s.learner, s.percent, "demonstrating", -5)
	if got := s.stands(t, rec); got["state"] != "reassessed" || got["checked_by"] != "Fresh check" {
		t.Errorf("the named check: %v", got)
	}
}
