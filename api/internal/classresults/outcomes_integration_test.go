package classresults

import (
	"fmt"
	"net/http"
	"testing"
)

// standing gives a learner their average on the topic over so many marked pieces. Their mastery score is far lower, as
// most of what it asks for is still to do.
func (w *room) standing(learner int64, percent float64, pieces int) {
	w.t.Helper()
	w.run(`INSERT INTO learner_skill_mastery (learner_id, skill_code, subject_key, weighted_mastery_score, marked_average, marked_pieces, status)
		VALUES ($1, 'skill-subject-' || $2::text || '-t' || $3::text, 'results', 5, $4, $5, 'developing')`, learner, fmt.Sprint(w.subject), fmt.Sprint(w.topic), percent, pieces)
}

// shows records what one piece of marked work said of a learner on an outcome.
func (w *room) shows(learner, outcome int64, level string) {
	w.t.Helper()
	work := w.id(`INSERT INTO assessments_assessment (type, source, max_score, title, instructions, is_published, topic_id, created_by_id, builder_config, created_at)
		VALUES ('assignment', 'manual_school_test', 10, 'Roots at the market', '', true, $1, $2, '{}', now()) RETURNING id`, w.topic, w.teacher)
	w.run(`INSERT INTO assessment_classes (assessment_id, class_id) VALUES ($1, $2)`, work, w.class)
	hand := w.id(`INSERT INTO assessments_submission (assessment_id, student_id, status, submitted_at, answers_data) VALUES ($1, $2, 'graded', now(), '{}') RETURNING id`, work, learner)
	w.run(`INSERT INTO competency_evidence (learner_id, competency_id, level, source_kind, source_id, recorded_at) VALUES ($1, $2, $3, 'assignment', $4, clock_timestamp())`, learner, outcome, level, hand)
}

func TestATopicIsReadFromTheClassToTheOutcomeToTheLearner(t *testing.T) {
	w := newRoom(t)
	for i, percent := range []float64{30, 40, 45, 90, 85} {
		w.standing(w.learners[i], percent, 2)
	}
	w.standing(w.learners[5], 100, 1) // one piece is no reason to call a learner ready
	w.shows(w.learners[0], w.easy, "demonstrating")
	w.shows(w.learners[0], w.harder, "demonstrating")
	w.shows(w.learners[0], w.harder, "further_practice") // the newest word stands
	w.shows(w.learners[1], w.harder, "developing")

	var list Outcomes
	if code := w.read(w.teacher, pathOutcomes, &list); code != http.StatusOK || len(list.Topics) != 1 {
		t.Fatalf("status %d, %+v", code, list)
	}
	if s := list.Topics[0]; s.Learners != 6 || s.Assessed != 5 || s.Tried != 6 || *s.Average != 58 || s.Band != "reteach" || s.Name != "Quadratics" {
		t.Errorf("the topic is %+v, average %d", s, *s.Average)
	}

	var d TopicDetail
	path := fmt.Sprintf("%s%d/", pathOutcomes, w.topic)
	if code := w.read(w.teacher, path, &d); code != http.StatusOK || len(d.Outcomes) != 2 || len(d.Results) != 6 {
		t.Fatalf("status %d, %+v", code, d)
	}
	easy, harder := d.Outcomes[0], d.Outcomes[1]
	if easy.Shown != 1 || easy.Nearly+easy.Practice != 0 || harder.Shown != 0 || harder.Nearly != 1 || harder.Practice != 1 {
		t.Errorf("the outcomes are %+v and %+v", easy, harder)
	}
	if len(harder.Learners) != 2 || harder.Learners[0].ID != w.learners[0] || harder.Learners[0].Work != "Roots at the market" {
		t.Errorf("who needs practice comes first, with the work behind it: %+v", harder.Learners)
	}
	for _, r := range d.Results {
		if r.ID == w.learners[5] && (!r.SoFar || r.Band != "unknown") {
			t.Errorf("one piece judged a learner: %+v", r)
		}
	}
}

func TestFewerThanFiveAssessedSayNothingOfTheClass(t *testing.T) {
	w := newRoom(t)
	w.standing(w.learners[0], 20, 3)
	w.shows(w.learners[1], w.easy, "developing") // a level and no mark, as a practical gives
	var list Outcomes
	w.read(w.teacher, pathOutcomes, &list)
	if s := list.Topics[0]; s.Assessed != 1 || s.Tried != 2 || s.Average != nil || s.Band != "unknown" {
		t.Errorf("the topic is %+v", s)
	}
}

func TestATermKeepsTheTopicsWorkedOnInIt(t *testing.T) {
	w := newRoom(t)
	w.standing(w.learners[0], 60, 2)
	term := func(name, from, to string) int64 {
		return w.id(`INSERT INTO scheduling_academicterm (institution_id, name, start_date, end_date, is_active) VALUES ($1, $2, current_date + $3::int, current_date + $4::int, false) RETURNING id`, w.school, name, from, to)
	}
	before, now := term("Term 2", "-200", "-100"), term("Term 3", "-30", "30")
	w.shows(w.learners[0], w.easy, "developing")
	for id, want := range map[int64]int{before: 0, now: 1} {
		var list Outcomes
		if code := w.read(w.teacher, fmt.Sprintf("%s?term=%d", pathOutcomes, id), &list); code != http.StatusOK || len(list.Topics) != want {
			t.Errorf("term %d: status %d, %d topics, want %d", id, code, len(list.Topics), want)
		}
	}
}

func TestOutcomesAreOnlyForTheClassesTeacher(t *testing.T) {
	w := newRoom(t)
	w.standing(w.learners[0], 60, 2)
	elsewhere := w.id(`SELECT id FROM curriculum_topic WHERE subject_id <> $1 LIMIT 1`, w.subject)
	for who, path := range map[string]string{
		"another teacher's class":  fmt.Sprintf("%s?classes=%d", pathOutcomes, w.theirs),
		"a topic of another class": fmt.Sprintf("%s%d/", pathOutcomes, elsewhere),
		"a topic of theirs":        fmt.Sprintf("%s%d/?classes=%d", pathOutcomes, w.topic, w.theirs),
		"no topic":                 pathOutcomes + "x/",
	} {
		if code, _ := w.Call(w.teacher, http.MethodGet, path, nil); code != http.StatusNotFound {
			t.Errorf("%s: %d", who, code)
		}
	}
	var theirs Outcomes
	if w.read(w.learners[0], pathOutcomes, &theirs); len(theirs.Topics) != 0 {
		t.Error("a learner read the class's outcomes")
	}
}
