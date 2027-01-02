package classresults

import (
	"fmt"
	"net/http"
	"testing"
)

func (w *room) practice(title, difficulty, origin string, school any) int64 {
	w.t.Helper()
	id := w.id(`INSERT INTO exercises (title, curriculum_version_id, class_level_id, subject_id, topic_id, difficulty, origin, institution_id, status, published_at)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'published', now()) RETURNING id`, title, w.version, w.level, w.subject, w.topic, difficulty, origin, school)
	w.run(`INSERT INTO exercise_questions (exercise_id, position, type, prompt, options, answer, marks) VALUES ($1, 1, 'multiple_choice', 'Which?', '{yes,no}', 0, 1)`, id)
	return id
}

func titlesOf(s Study) (out []string) {
	for _, o := range s.Options {
		out = append(out, o.Title)
	}
	return out
}

func TestWhatCanBeSetOnATopicIsWhatTheClassMayOpen(t *testing.T) {
	w := newRoom(t)
	named, _, _ := w.exercise() // standard, on the harder outcome too
	easy := w.practice("The first steps", "foundation", "maple", nil)
	w.practice("Another school's", "foundation", "school", w.School("Next Door"))

	var s Study
	path := fmt.Sprintf("%s?classes=%d&topic=%d", pathStudy, w.class, w.topic)
	if code := w.read(w.teacher, path, &s); code != http.StatusOK || len(s.Options) != 2 || len(s.Topics) != 1 {
		t.Fatalf("status %d, study %+v", code, s)
	}
	if o := s.Options[0]; o.Ref != fmt.Sprintf("exercise:%d", easy) || !o.Suggested || o.Minutes != exerciseLeast || o.Questions != 1 {
		t.Errorf("for support the easiest comes first and is picked, not %+v of %v", o, titlesOf(s))
	}

	w.read(w.teacher, fmt.Sprintf("%s&outcome=%d", path, w.harder), &s)
	if o := s.Options[0]; o.Ref != fmt.Sprintf("exercise:%d", named) || !o.OnOutcome || !o.Suggested {
		t.Errorf("practice on the outcome itself comes first, not %v", titlesOf(s))
	}

	w.read(w.teacher, path+"&purpose=challenge", &s)
	if len(s.Options) != 1 || s.Options[0].Ref != fmt.Sprintf("exercise:%d", named) {
		t.Errorf("a challenge leaves out the easiest, not %v", titlesOf(s))
	}

	for _, l := range w.learners[:4] {
		w.run(`INSERT INTO exercise_attempts (exercise_id, learner_id, answers, results, self_checks, score, max_score, checked) VALUES ($1, $2, '{}', '[]', '{}', 0, 1, true)`, easy, l)
	}
	w.read(w.teacher, path, &s)
	if o := s.Options[0]; o.Ref != fmt.Sprintf("exercise:%d", named) || !o.Suggested || len(s.Options) != 2 {
		t.Errorf("questions most of the class has met come after those it hasn't, not %v", titlesOf(s))
	}

	for who, at := range map[string]string{
		"another teacher's class": fmt.Sprintf("%s?classes=%d&topic=%d", pathStudy, w.theirs, w.topic),
		"a topic of another class": fmt.Sprintf("%s?classes=%d&topic=%d", pathStudy, w.class,
			w.id(`SELECT id FROM curriculum_topic WHERE subject_id <> $1 LIMIT 1`, w.subject)),
	} {
		if code, _ := w.Call(w.teacher, http.MethodGet, at, nil); code != http.StatusNotFound {
			t.Errorf("%s: %d", who, code)
		}
	}
}

func TestEachQuestionSaysWhereStudyForItIs(t *testing.T) {
	w := newRoom(t)
	id, first, second := w.exercise()
	w.try(id, w.learners[0], first, second, 1, 0)
	var d Detail
	w.read(w.teacher, fmt.Sprintf("%sexercise-%d/", pathResults, id), &d)
	if q := d.Questions[1]; q.TopicID == nil || *q.TopicID != w.topic || q.OutcomeID == nil || *q.OutcomeID != w.harder {
		t.Errorf("the question is %+v", q)
	}

	// A criterion that names no outcome is looked for under the work's own topic.
	work := w.id(`INSERT INTO assessments_assessment (type, source, max_score, title, instructions, is_published, topic_id, created_by_id, builder_config, created_at)
		VALUES ('assignment', 'manual_school_test', 10, 'Roots', '', true, $1, $2, '{}', now()) RETURNING id`, w.topic, w.teacher)
	w.run(`INSERT INTO assessment_classes (assessment_id, class_id) VALUES ($1, $2)`, work, w.class)
	w.run(`INSERT INTO assessment_rubric_lines (assessment_id, position, name, description, weight, levels) VALUES ($1, 1, 'Method', '', 100, 4)`, work)
	w.run(`INSERT INTO grading_graderecord (submission_id, score, teacher_feedback, graded_at, rubric_scores) SELECT s, 6, '', now(), '{"c1": 6}' FROM (SELECT $1::bigint) x(s)`,
		w.id(`INSERT INTO assessments_submission (assessment_id, student_id, status, submitted_at, answers_data) VALUES ($1, $2, 'submitted', now(), '{}') RETURNING id`, work, w.learners[0]))
	w.read(w.teacher, fmt.Sprintf("%swork-%d/", pathResults, work), &d)
	if len(d.Questions) != 1 || d.Questions[0].TopicID == nil || *d.Questions[0].TopicID != w.topic {
		t.Errorf("the criterion is %+v", d.Questions)
	}
}
