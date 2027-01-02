package teacherlearners

import (
	"context"
	"net/http"
	"strings"
	"testing"
)

const pathSupport = "/api/v1/teacher/learners/interventions/"

// supportWorld is a class where Amy and Ben have a gap in Algebra, which Maple holds an exercise on, and only Amy's
// parent is linked.
type supportWorld struct {
	*classWorld
	cohort, exercise, parent int64
}

func newSupportWorld(t *testing.T) *supportWorld {
	t.Helper()
	w := &supportWorld{classWorld: newClassWorld(t)}
	w.exercise = w.id(`INSERT INTO exercises (title, curriculum_version_id, class_level_id, subject_id, topic_id, difficulty, origin, status, published_at)
		SELECT 'Equations from words', $1, t.class_level_id, t.subject_id, t.id, 'foundation', 'maple', 'published', now()
		FROM curriculum_topic t WHERE t.id = $2 RETURNING id`, w.version, w.algebra)
	w.parent = w.Person("parent", "", 0)
	w.LinkParent(w.parent, w.amy, "approved")
	w.weak(w.amy, w.algebra)
	w.weak(w.ben, w.algebra)
	w.cohort = w.page(w.teacher).ActiveCohort.ID
	t.Cleanup(func() {
		ctx := context.Background()
		_, _ = w.Pool.Exec(ctx, `DELETE FROM study_recommendations WHERE author_id = $1`, w.teacher)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM learner_learning_gaps WHERE learner_id = ANY($1)`, []int64{w.amy, w.ben})
		_, _ = w.Pool.Exec(ctx, `DELETE FROM msg_threads WHERE staff_id = $1`, w.teacher)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM study_squads WHERE class_id = $1`, w.class)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM exercises WHERE id = $1`, w.exercise)
	})
	return w
}

// weak records a gap in the topic as the mastery engine keeps it.
func (w *classWorld) weak(learner, topic int64) {
	w.t.Helper()
	w.run(`INSERT INTO learner_learning_gaps (learner_id, gap_code, skill_code, subject_key, category, severity, summary)
		SELECT $1, 'gap-' || t.id, 'skill-subject-' || t.subject_id || '-t' || t.id, 'subject-' || t.subject_id, 'application_gap', 'high', 'Needs practice.'
		FROM curriculum_topic t WHERE t.id = $2`, learner, topic)
}

func (w *supportWorld) support(body map[string]any) (int, map[string]any) {
	w.t.Helper()
	body["cohort_id"] = w.cohort
	return w.Call(w.teacher, http.MethodPost, pathSupport, body)
}

// studies counts the study the teacher has set the learner on the exercise.
func (w *supportWorld) studies(learner int64) int64 {
	w.t.Helper()
	return w.id(`SELECT count(*) FROM study_recommendation_recipients rr JOIN study_recommendations r ON r.id = rr.recommendation_id
		WHERE rr.learner_id = $1 AND r.author_id = $2 AND r.resource_ref = 'exercise:' || $3::bigint AND r.status = 'active'`, learner, w.teacher, w.exercise)
}

func notSent(t *testing.T, body map[string]any) []string {
	t.Helper()
	out := []string{}
	for _, raw := range body["not_sent"].([]any) {
		out = append(out, raw.(map[string]any)["reason"].(string))
	}
	return out
}

func TestAPackSetsEachLearnerStudyOnTheirGapOnce(t *testing.T) {
	w := newSupportWorld(t)
	send := map[string]any{"student_ids": []int64{w.amy, w.ben}, "kind": "intervention_pack", "summary": "Sent a pack.", "include_video": true, "include_questions": true, "auto_assign": true}
	code, body := w.support(send)
	if code != http.StatusCreated || len(notSent(t, body)) != 0 {
		t.Fatalf("send the pack = %d %v", code, body)
	}
	for _, learner := range []int64{w.amy, w.ben} {
		if n := w.studies(learner); n != 1 {
			t.Errorf("learner %d has %d pieces of study, want 1", learner, n)
		}
		if n := w.Notes(learner, "study"); n != 1 {
			t.Errorf("learner %d was told %d times, want once", learner, n)
		}
	}
	first := body["interventions"].([]any)[0].(map[string]any)
	if says := first["summary"].(string); !strings.Contains(says, "Equations from words") || strings.Contains(says, "video") {
		t.Errorf("the record says %q, want what was really set", says)
	}

	// Nothing is left to set, so a second press sets nothing and says so.
	code, body = w.support(send)
	if code != http.StatusConflict || !strings.Contains(body["detail"].(string), "Algebra") {
		t.Fatalf("send it again = %d %v", code, body)
	}
	if n := w.studies(w.amy); n != 1 {
		t.Errorf("Amy has %d pieces of study after a second press, want 1", n)
	}
}

func TestAPackSaysWhoGotNothing(t *testing.T) {
	w := newSupportWorld(t)
	w.run(`DELETE FROM learner_learning_gaps WHERE learner_id = $1`, w.ben)
	code, body := w.support(map[string]any{"student_ids": []int64{w.amy, w.ben}, "kind": "intervention_pack", "summary": "x", "include_questions": true})
	if code != http.StatusCreated || len(body["interventions"].([]any)) != 1 {
		t.Fatalf("send = %d %v", code, body)
	}
	if why := notSent(t, body); len(why) != 1 || !strings.Contains(why[0], "No gap") {
		t.Errorf("not sent = %v", why)
	}
	if code, body = w.support(map[string]any{"student_ids": []int64{w.amy}, "kind": "intervention_pack", "summary": "x"}); code != http.StatusBadRequest {
		t.Errorf("a pack of nothing = %d %v", code, body)
	}
}

func TestAParentUpdateReachesTheParentAsAMessage(t *testing.T) {
	w := newSupportWorld(t)
	words := "Amy is working on forming equations this week."
	code, body := w.support(map[string]any{"student_ids": []int64{w.amy}, "kind": "parent_update", "summary": words, "competency_label": "Algebra"})
	if code != http.StatusCreated {
		t.Fatalf("send the update = %d %v", code, body)
	}
	if n := w.id(`SELECT count(*) FROM msg_messages m JOIN msg_threads t ON t.id = m.thread_id WHERE t.student_id = $1 AND t.staff_id = $2 AND m.body = $3`, w.amy, w.teacher, words); n != 1 {
		t.Errorf("%d messages, want 1", n)
	}
	if n := w.Notes(w.parent, "message"); n != 1 {
		t.Errorf("the parent was told %d times, want once", n)
	}
	if n := w.Notes(w.amy, "message"); n != 0 {
		t.Errorf("the learner was told %d times of a message to the parent", n)
	}
	code, body = w.support(map[string]any{"student_ids": []int64{w.ben}, "kind": "parent_update", "summary": words})
	if code != http.StatusConflict || !strings.Contains(body["detail"].(string), "parent") {
		t.Errorf("no parent linked = %d %v", code, body)
	}
}

func TestASupportGroupIsASquadOfTheClass(t *testing.T) {
	w := newSupportWorld(t)
	group := func(learners ...int64) (int, map[string]any) {
		return w.support(map[string]any{"student_ids": learners, "kind": "small_group", "summary": "x", "group_name": "Algebra Support Group", "topic_id": w.algebra})
	}
	if code, body := group(w.amy); code != http.StatusBadRequest || !strings.Contains(body["detail"].(string), "at least 2") {
		t.Fatalf("a group of one = %d %v", code, body)
	}
	if code, body := group(w.amy, w.ben); code != http.StatusCreated {
		t.Fatalf("start the group = %d %v", code, body)
	}
	if n := w.id(`SELECT count(*) FROM study_squad_members m JOIN study_squads s ON s.id = m.squad_id
		WHERE s.class_id = $1 AND s.name = 'Algebra Support Group' AND s.topic_id = $2 AND m.removed_at IS NULL`, w.class, w.algebra); n != 2 {
		t.Errorf("%d learners in the squad, want 2", n)
	}
	// One more joins the group that is running.
	cat := w.Person("student", "student", w.school)
	w.Enrol(w.class, cat)
	if code, body := group(cat); code != http.StatusCreated {
		t.Fatalf("add one more = %d %v", code, body)
	}
	if n := w.id(`SELECT count(*) FROM study_squads WHERE class_id = $1`, w.class); n != 1 {
		t.Errorf("%d squads, want 1", n)
	}
	// Whoever is in it already is not written down a second time, and the teacher is told.
	records := func() int64 {
		return w.id(`SELECT count(*) FROM teacher_learner_interventions WHERE teacher_id = $1 AND kind = 'small_group'`, w.teacher)
	}
	before := records()
	if code, body := group(w.amy, w.ben); code != http.StatusConflict || !strings.Contains(body["detail"].(string), "already in") {
		t.Errorf("the same group again = %d %v", code, body)
	}
	dan := w.Person("student", "student", w.school)
	w.Enrol(w.class, dan)
	code, body := group(w.amy, dan)
	if why := notSent(t, body); code != http.StatusCreated || len(why) != 1 || !strings.Contains(why[0], "already in") {
		t.Errorf("one old, one new = %d %v", code, body)
	}
	if n := records() - before; n != 1 {
		t.Errorf("%d new records, want 1 for the learner who joined", n)
	}
	page := w.page(w.teacher)
	if len(page.Groups) != 1 || page.Groups[0].Squad == 0 || len(page.Groups[0].StudentIDs) != 4 {
		t.Errorf("groups on the page = %+v", page.Groups)
	}
}
