package classresults

import (
	"fmt"
	"net/http"
	"testing"
)

// graded is a learner's marked work on the harder outcome out of ten, and the evidence it left. Half of it is marked by
// a rubric whose other criterion speaks for no outcome and got nothing.
func (w *room) graded(learner int64, score int) int64 {
	w.t.Helper()
	work := w.id(`INSERT INTO assessments_assessment (type, source, max_score, title, instructions, is_published, topic_id, created_by_id, builder_config, created_at)
		VALUES ('assignment', 'manual_school_test', 10, 'Solve it', '', true, $1, $2, '{}', now()) RETURNING id`, w.topic, w.teacher)
	hand := w.id(`INSERT INTO assessments_submission (assessment_id, student_id, status, submitted_at, answers_data) VALUES ($1, $2, 'graded', now(), '{}') RETURNING id`, work, learner)
	given, rubric := float64(score), "{}"
	if learner%2 == 0 {
		w.run(`INSERT INTO assessment_rubric_lines (assessment_id, position, name, description, weight, levels, competency_id) VALUES ($1, 1, 'Neatness', '', 50, 4, NULL), ($1, 2, 'Solving', '', 50, 4, $2)`, work, w.harder)
		given /= 2
		rubric = fmt.Sprintf(`{"c1": 0, "c2": %g}`, given)
	}
	w.run(`INSERT INTO grading_graderecord (submission_id, score, teacher_feedback, graded_at, rubric_scores) VALUES ($1, $2, '', now(), $3)`, hand, given, rubric)
	return w.id(`INSERT INTO competency_evidence (learner_id, competency_id, level, source_kind, source_id) VALUES ($1, $2, 'developing', 'assignment', $3) RETURNING id`, learner, w.harder, hand)
}

func (w *room) checked(rec, learner int64, own string, before, after int) {
	w.t.Helper()
	w.run(`UPDATE study_recommendation_recipients SET state = 'reassessed', own_state = $3, evidence_id = $4, result_id = $5 WHERE recommendation_id = $1 AND learner_id = $2`,
		rec, learner, own, w.graded(learner, before), w.graded(learner, after))
}

func TestMarksBeforeAndAfterEachKindOfStudy(t *testing.T) {
	w := newRoom(t)
	read := func(who int64, query string) (int, []Help) {
		var out Helps
		code := w.read(who, pathHelps+query, &out)
		return code, out.Kinds
	}
	exercise, first, second := w.exercise()
	by := func(rec int64) int64 {
		w.run(`UPDATE study_recommendations SET resource_ref = 'exercise:' || $2::bigint, created_at = now() - interval '2 days' WHERE id = $1`, rec, exercise)
		return rec
	}
	for _, l := range w.learners {
		w.try(exercise, l, first, second, 1, 1)
	}
	w.run(`UPDATE exercise_attempts SET submitted_at = now() + interval '1 hour' WHERE exercise_id = $1 AND learner_id = $2`, exercise, w.learners[0]) // after the later work
	practice := by(w.set(w.other, "Practise it", w.harder, w.learners...))
	for _, l := range w.learners[:4] {
		w.checked(practice, l, "attempted", 4, 7)
	}
	w.checked(practice, w.learners[4], "started", 1, 10) // only opened it
	code, kinds := read(w.teacher, "")
	if code != http.StatusOK || len(kinds) != 1 || kinds[0].Learners != 3 || kinds[0].Before != nil || kinds[0].Change != nil {
		t.Fatalf("fewer than five learners = %d %+v", code, kinds)
	}

	w.checked(practice, w.learners[4], "attempted", 9, 9)
	if _, kinds = read(w.teacher, ""); kinds[0].Learners != 4 {
		t.Errorf("a try made only after the later work = %+v", kinds)
	}
	w.run(`UPDATE exercise_attempts SET submitted_at = now() - interval '1 day' WHERE exercise_id = $1`, exercise)
	again := by(w.set(w.teacher, "Practise it more", w.harder, w.learners[4]))
	w.checked(again, w.learners[4], "attempted", 7, 5) // the learner's own average: 8 before, 7 after
	harder := by(w.set(w.teacher, "Harder work", w.harder, w.learners[0]))
	w.run(`UPDATE study_recommendations SET purpose = 'challenge' WHERE id = $1`, harder)
	w.checked(harder, w.learners[0], "attempted", 10, 0)
	video := w.set(w.teacher, "Watch it", w.harder, w.learners[0], w.learners[1])
	w.run(`UPDATE study_recommendations SET resource_kind = 'video' WHERE id = $1`, video)
	for l, when := range map[int64]string{w.learners[0]: "-1 hour", w.learners[1]: "1 hour"} {
		w.run(`INSERT INTO study_recommendation_events (recommendation_id, learner_id, event_key, kind, created_at) VALUES ($1, $2, gen_random_uuid()::text, 'finished', now() + $3::text::interval)`, video, l, when)
	}
	w.checked(video, w.learners[0], "awaiting_marking", 5, 6)
	w.checked(video, w.learners[1], "awaiting_marking", 5, 6)
	_, kinds = read(w.teacher, "")
	if len(kinds) != 2 || kinds[1].Kind != helpVideo || kinds[1].Learners != 1 || kinds[0].Kind != helpPractice || kinds[0].Learners != 5 || *kinds[0].Before != 48 || *kinds[0].After != 70 || *kinds[0].Change != 22 {
		t.Errorf("five learners = %+v", kinds)
	}

	if _, kinds = read(w.teacher, fmt.Sprintf("?topic=%d", w.topic+1000000)); len(kinds) != 0 {
		t.Errorf("another topic = %+v", kinds)
	}
	if code, _ = read(w.teacher, fmt.Sprintf("?classes=%d", w.theirs)); code != http.StatusNotFound {
		t.Errorf("another teacher's class = %d", code)
	}
}
