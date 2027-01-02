package classresults

import (
	"fmt"
	"net/http"
	"testing"
)

// set records one thing a teacher set for learners, as POST teacher/study-recommendations/ keeps it.
func (w *room) set(by int64, title string, outcome any, learners ...int64) int64 {
	w.t.Helper()
	id := w.id(`INSERT INTO study_recommendations (author_id, school_id, idempotency_key, subject, skill, goal, criterion, purpose, resource_kind, resource_title, effort_minutes, due_on, review_on, competency_id)
		VALUES ($1, $2, gen_random_uuid()::text, $3, 'Quadratics', 'Show it', 'Show it alone', 'support', 'exercise', $4, 20, current_date + 7, current_date + 11, $5) RETURNING id`,
		by, w.school, fmt.Sprintf("Results %d", w.teacher), title, outcome)
	for _, l := range learners {
		w.run(`INSERT INTO study_recommendation_recipients (recommendation_id, learner_id) VALUES ($1, $2)`, id, l)
	}
	w.t.Cleanup(func() {
		w.run(`DELETE FROM study_recommendations WHERE id = $1`, id)
	})
	return id
}

func TestWhatWasSetTogetherIsOneLineOfSupport(t *testing.T) {
	w := newRoom(t)
	a, b := w.learners[0], w.learners[1]
	video, practice := w.set(w.teacher, "Watch it", w.harder, a, b), w.set(w.teacher, "Practise it", w.harder, a, b)
	w.set(w.teacher, "Another outcome", w.easy, a)
	w.set(w.other, "A colleague's", w.harder, a)
	w.run(`UPDATE study_recommendation_recipients SET state = 'attempted' WHERE learner_id = $1 AND recommendation_id = ANY($2)`, a, []int64{video, practice})
	w.run(`UPDATE study_recommendation_recipients SET state = 'attempted' WHERE learner_id = $1 AND recommendation_id = $2`, b, video)

	var list SupportList
	if code := w.read(w.teacher, pathSupport, &list); code != http.StatusOK || len(list.Support) != 2 {
		t.Fatalf("status %d, %+v", code, list)
	}
	s := list.Support[1]
	if s.Outcome != "Solves" || s.Topic != "Quadratics" || len(s.Studies) != 2 || len(s.Learners) != 2 || s.Finished != 1 || s.Stage != stageInProgress {
		t.Errorf("the two things set together are %+v", s)
	}

	parent := w.Person("parent", "", 0)
	w.run(`INSERT INTO study_support_actions (recommendation_id, learner_id, parent_id, action) VALUES ($1, $3, $4, 'seen'), ($2, $3, $4, 'seen'), ($1, $3, $4, 'tried')`, video, practice, a, parent)
	w.run(`UPDATE study_recommendation_recipients SET state = 'reassessed', result = 'unchanged', conference = true WHERE learner_id = $1 AND recommendation_id = ANY($2)`, b, []int64{video, practice})
	list = SupportList{}
	w.read(w.teacher, pathSupport, &list)
	if s := list.Support[0]; s.Learners[1].Family != familyHelped || s.Learners[0].Family != "" {
		t.Errorf("what a parent said is theirs alone: %+v", s.Learners)
	}
	if s := list.Support[0]; s.Stage != stageNeedsYou || s.Learners[0].ID != b || s.Learners[0].Reason != reasonTalk || s.Checked != 1 {
		t.Errorf("what needs the teacher comes first, with who: %+v", s)
	}
}

func TestSupportIsReadForTheClassesAndTermAskedFor(t *testing.T) {
	w := newRoom(t)
	w.set(w.teacher, "Practise it", w.harder, w.learners[0])
	before := w.id(`INSERT INTO scheduling_academicterm (institution_id, name, start_date, end_date, is_active) VALUES ($1, 'Term 2', current_date - 200, current_date - 100, false) RETURNING id`, w.school)
	empty := w.Class(w.school, w.teacher)
	w.run(`UPDATE classes_class SET class_level_id = $1, institution_subject_id = $2 WHERE id = $3`, w.level, w.offered, empty)
	for who, c := range map[string]struct {
		query      string
		code, want int
	}{
		"their class":             {fmt.Sprintf("?classes=%d", w.class), http.StatusOK, 1},
		"a class without them":    {fmt.Sprintf("?classes=%d", empty), http.StatusOK, 0},
		"an earlier term":         {fmt.Sprintf("?term=%d", before), http.StatusOK, 0},
		"another teacher's class": {fmt.Sprintf("?classes=%d", w.theirs), http.StatusNotFound, 0},
	} {
		var list SupportList
		if code := w.read(w.teacher, pathSupport+c.query, &list); code != c.code || len(list.Support) != c.want {
			t.Errorf("%s: %d with %d, want %d with %d", who, code, len(list.Support), c.code, c.want)
		}
	}
}
