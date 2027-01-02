package classresults

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"slices"
	"testing"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

// room is a school's Mathematics class with six learners, and another teacher's class beside it.
type room struct {
	*testkit.World
	t                              *testing.T
	school, teacher, other         int64
	class, theirs                  int64
	level, subject, topic          int64
	learners                       []int64
	version, offered, easy, harder int64
}

func (w *room) id(q string, args ...any) int64 {
	w.t.Helper()
	var id int64
	if err := w.Pool.QueryRow(context.Background(), q, args...).Scan(&id); err != nil {
		w.t.Fatalf("%s: %v", q, err)
	}
	return id
}

func (w *room) run(q string, args ...any) {
	w.t.Helper()
	if _, err := w.Pool.Exec(context.Background(), q, args...); err != nil {
		w.t.Fatalf("%s: %v", q, err)
	}
}

func newRoom(t *testing.T) *room {
	t.Helper()
	w := &room{World: testkit.New(t), t: t}
	r := chi.NewRouter()
	NewHandler(w.Pool, w.Auth.RequireUser).Mount(r)
	w.Router = r
	w.school = w.School("Results School")
	w.teacher, w.other = w.Person("teacher", "subject_teacher", w.school), w.Person("teacher", "subject_teacher", w.school)
	w.level = w.ClassLevel()
	w.subject = w.id(`INSERT INTO curriculum_subject (name) VALUES ($1) RETURNING id`, fmt.Sprintf("Results %d", w.teacher))
	w.offered = w.id(`INSERT INTO institutions_institutionsubject (is_offered, institution_id, subject_id) VALUES (true, $1, $2) RETURNING id`, w.school, w.subject)
	w.topic = w.id(`INSERT INTO curriculum_topic (name, "order", class_level_id, subject_id) VALUES ('Quadratics', 1, $1, $2) RETURNING id`, w.level, w.subject)
	track := w.id(`SELECT e.track_id FROM curriculum_classlevel l JOIN curriculum_educationlevel e ON e.id = l.level_id WHERE l.id = $1`, w.level)
	w.version = w.id(`INSERT INTO curriculum_curriculumversion (version_label, is_active, release_date, track_id) VALUES ('results-test', false, current_date, $1) RETURNING id`, track)
	outcome := func(says string) int64 {
		return w.id(`INSERT INTO curriculum_topiccompetency (description, curriculum_version_id, topic_id) VALUES ($1, $2, $3) RETURNING id`, says, w.version, w.topic)
	}
	w.easy, w.harder = outcome("Factorises"), outcome("Solves")
	w.class, w.theirs = w.Class(w.school, w.teacher), w.Class(w.school, w.other)
	w.run(`UPDATE classes_class SET class_level_id = $1, institution_subject_id = $2 WHERE id = ANY($3)`, w.level, w.offered, []int64{w.class, w.theirs})
	for range 6 {
		l := w.Person("student", "student", w.school)
		w.Enrol(w.class, l)
		w.learners = append(w.learners, l)
	}
	t.Cleanup(func() {
		ctx := context.Background()
		for _, q := range []string{
			`DELETE FROM exercises WHERE subject_id = $1`,
			`DELETE FROM assessments_assessment WHERE topic_id IN (SELECT id FROM curriculum_topic WHERE subject_id = $1)`,
			`DELETE FROM curriculum_topiccompetency WHERE topic_id IN (SELECT id FROM curriculum_topic WHERE subject_id = $1)`,
			`DELETE FROM curriculum_topic WHERE subject_id = $1`,
			`UPDATE classes_class SET institution_subject_id = NULL WHERE institution_subject_id IN (SELECT id FROM institutions_institutionsubject WHERE subject_id = $1)`,
			`DELETE FROM institutions_institutionsubject WHERE subject_id = $1`,
			`DELETE FROM curriculum_subject WHERE id = $1`,
		} {
			_, _ = w.Pool.Exec(ctx, q, w.subject)
		}
		_, _ = w.Pool.Exec(ctx, `DELETE FROM curriculum_curriculumversion WHERE id = $1`, w.version)
	})
	return w
}

// exercise is a published exercise of two one-mark questions, the second on the harder outcome.
func (w *room) exercise() (id, first, second int64) {
	w.t.Helper()
	id = w.id(`INSERT INTO exercises (title, curriculum_version_id, class_level_id, subject_id, topic_id, outcome_id, difficulty, origin, institution_id, status, published_at, created_by)
		VALUES ('Quadratics practice', $1, $2, $3, $4, $5, 'standard', 'school', $6, 'published', now(), $7) RETURNING id`, w.version, w.level, w.subject, w.topic, w.easy, w.school, w.teacher)
	ask := func(n int, prompt string, outcome any) int64 {
		return w.id(`INSERT INTO exercise_questions (exercise_id, position, type, prompt, options, answer, marks, outcome_id) VALUES ($1, $2, 'multiple_choice', $3, '{yes,no}', 0, 1, $4) RETURNING id`, id, n, prompt, outcome)
	}
	return id, ask(1, "Factorise it", nil), ask(2, "Solve it", w.harder)
}

func (w *room) try(exercise, learner, first, second int64, a, b int) {
	w.t.Helper()
	results, _ := json.Marshal([]map[string]any{{"question": first, "marks": a, "max": 1}, {"question": second, "marks": b, "max": 1}})
	w.run(`INSERT INTO exercise_attempts (exercise_id, learner_id, answers, results, self_checks, score, max_score, checked) VALUES ($1, $2, '{}', $3, '{}', $4, 2, true)`,
		exercise, learner, string(results), a+b)
}

func (w *room) read(user int64, path string, out any) int {
	w.t.Helper()
	code, body := w.Call(user, http.MethodGet, path, nil)
	raw, _ := json.Marshal(body)
	if err := json.Unmarshal(raw, out); err != nil {
		w.t.Fatalf("%s: %v", path, err)
	}
	return code
}

func TestAnExerciseIsReadByItsFirstTriesQuestionByQuestion(t *testing.T) {
	w := newRoom(t)
	id, first, second := w.exercise()
	for i, l := range w.learners[:5] {
		w.try(id, l, first, second, 1, i/4) // everyone factorises, one in five solves
	}
	w.try(id, w.learners[0], first, second, 1, 1) // a later try, with the answers seen

	var list List
	if code := w.read(w.teacher, pathResults, &list); code != http.StatusOK || len(list.Assessments) != 1 || len(list.Classes) != 1 {
		t.Fatalf("status %d, list %+v", code, list)
	}
	a := list.Assessments[0]
	if a.Kind != "exercise" || a.Summary.Marked != 5 || *a.Summary.Average != 60 || *a.Summary.Lowest != 50 || a.Topics[0] != "Quadratics" {
		t.Errorf("the exercise is %+v, average %d", a, *a.Summary.Average)
	}

	var d Detail
	path := pathResults + a.Key + "/"
	if code := w.read(w.teacher, path, &d); code != http.StatusOK || len(d.Questions) != 2 {
		t.Fatalf("status %d, detail %+v", code, d)
	}
	if q := d.Questions[1]; *q.Percent != 20 || q.Outcome != "Solves" || q.Doubt == nil || q.Detail != "yes" {
		t.Errorf("the question one in five got is %+v", q)
	}
	if d.Summary.Outcomes != 2 || d.Summary.Reteach != 0 {
		t.Errorf("%d of %d outcomes to teach again before the question is looked at", d.Summary.Reteach, d.Summary.Outcomes)
	}

	check := fmt.Sprintf("%squestions/%d/check/", path, second)
	if code, _ := w.Call(w.teacher, http.MethodPut, check, map[string]any{"fine": true}); code != http.StatusOK {
		t.Fatalf("saying the question is fine: %d", code)
	}
	w.read(w.teacher, path, &d)
	if q := d.Questions[1]; q.Doubt != nil || !q.Checked || q.Band != "reteach" || d.Summary.Reteach != 1 {
		t.Errorf("once it is fine the question is %+v, %d to teach again", q, d.Summary.Reteach)
	}
	w.Call(w.teacher, http.MethodPut, check, map[string]any{"fine": false})
	d = Detail{}
	if w.read(w.teacher, path, &d); d.Questions[1].Doubt == nil {
		t.Error("the teacher took their word back and the question is still fine")
	}
	if code, _ := w.Call(w.teacher, http.MethodPut, path+"questions/999999/check/", map[string]any{"fine": true}); code != http.StatusNotFound {
		t.Errorf("a question that isn't there: %d", code)
	}
}

func TestWorkMarkedForSomeLeavesTheRestOut(t *testing.T) {
	w := newRoom(t)
	work := w.id(`INSERT INTO assessments_assessment (type, source, max_score, title, instructions, is_published, topic_id, created_by_id, builder_config, created_at)
		VALUES ('assignment', 'manual_school_test', 20, 'Selling maize', '', true, $1, $2, '{"format": "homework"}', now()) RETURNING id`, w.topic, w.teacher)
	w.run(`INSERT INTO assessment_classes (assessment_id, class_id) VALUES ($1, $2)`, work, w.class)
	w.run(`INSERT INTO assessment_rubric_lines (assessment_id, position, name, description, weight, levels) VALUES ($1, 1, 'Method', 'Shows each step', 50, 4), ($1, 2, 'Answer', '', 50, 4)`, work)
	hand := func(learner int64) int64 {
		return w.id(`INSERT INTO assessments_submission (assessment_id, student_id, status, submitted_at, answers_data) VALUES ($1, $2, 'submitted', now(), '{}') RETURNING id`, work, learner)
	}
	marked := hand(w.learners[0])
	w.run(`INSERT INTO grading_graderecord (submission_id, score, teacher_feedback, graded_at, rubric_scores) VALUES ($1, 12, '', now(), '{"c1": 8, "c2": 4}')`, marked)
	hand(w.learners[1]) // waits for its mark

	var d Detail
	if code := w.read(w.teacher, fmt.Sprintf("%swork-%d/", pathResults, work), &d); code != http.StatusOK {
		t.Fatalf("status %d", code)
	}
	if d.Learners != 6 || d.Summary.Marked != 1 || *d.Summary.Average != 60 || !d.Rubric || len(d.Results) != 6 {
		t.Errorf("the work is %+v, %d results", d.Assessment, len(d.Results))
	}
	if len(d.Questions) != 2 || *d.Questions[0].Percent != 80 || d.Questions[0].Detail != "Shows each step" || *d.Questions[1].Percent != 40 {
		t.Errorf("the criteria are %+v", d.Questions)
	}
	w.run(`UPDATE assessments_assessment SET topic_id = NULL WHERE id = $1`, work)
	t.Cleanup(func() { w.run(`UPDATE assessments_assessment SET topic_id = $2 WHERE id = $1`, work, w.topic) })
	var list List
	if w.read(w.teacher, pathResults, &list); len(list.Assessments) != 1 || list.Assessments[0].Subject != fmt.Sprintf("Results %d", w.teacher) {
		t.Errorf("work on no topic is %+v, want its class's subject", list.Assessments)
	}
	for _, r := range d.Results {
		if (r.ID == w.learners[0]) != (r.Percent != nil) {
			t.Errorf("learner %d has %v", r.ID, r.Percent)
		}
	}
}

// Results open from the work itself, so they say which of the teacher's classes had it: only those can be read alone.
func TestWorkNamesTheClassesItWasFor(t *testing.T) {
	w := newRoom(t)
	stream, apart := w.Class(w.school, w.teacher), w.Class(w.school, w.teacher)
	w.run(`UPDATE classes_class SET class_level_id = $1, institution_subject_id = $2 WHERE id = ANY($3)`, w.level, w.offered, []int64{stream, apart})
	w.Enrol(stream, w.learners[5])
	w.Enrol(apart, w.Person("student", "student", w.school))
	id, first, second := w.exercise()
	w.try(id, w.learners[0], first, second, 1, 1)
	w.try(id, w.learners[5], first, second, 1, 0)
	for _, asked := range []string{"", fmt.Sprintf("?classes=%d", stream)} {
		var d Detail
		if code := w.read(w.teacher, fmt.Sprintf("%sexercise-%d/%s", pathResults, id, asked), &d); code != http.StatusOK {
			t.Fatalf("%q: status %d", asked, code)
		}
		var ids []int64
		for _, c := range d.Classes {
			ids = append(ids, c.ID)
		}
		slices.Sort(ids)
		if want := []int64{w.class, stream}; !slices.Equal(ids, want) {
			t.Errorf("%q: the work was for classes %v, want %v", asked, ids, want)
		}
	}
}

func TestNobodyReadsAnotherTeachersClass(t *testing.T) {
	w := newRoom(t)
	id, first, second := w.exercise()
	w.try(id, w.learners[0], first, second, 1, 1)
	key := fmt.Sprintf("exercise-%d", id)
	for _, path := range []string{fmt.Sprintf("%s?classes=%d", pathResults, w.class), fmt.Sprintf("%s%s/?classes=%d", pathResults, key, w.class), pathResults + key + "/"} {
		if code, _ := w.Call(w.other, http.MethodGet, path, nil); code != http.StatusNotFound {
			t.Errorf("another teacher read %s: %d", path, code)
		}
	}
	if code, _ := w.Call(w.other, http.MethodPut, fmt.Sprintf("%s%s/questions/%d/check/?classes=%d", pathResults, key, first, w.class), map[string]any{"fine": true}); code != http.StatusNotFound {
		t.Errorf("another teacher vouched for the question: %d", code)
	}
	if code, _ := w.Call(w.learners[0], http.MethodGet, pathResults+key+"/", nil); code == http.StatusOK {
		t.Error("a learner read the class's results")
	}
}
