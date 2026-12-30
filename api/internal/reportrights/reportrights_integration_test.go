package reportrights_test

import (
	"context"
	"fmt"
	"testing"

	"github.com/O-Mario88/maple-online-School/api/internal/reportrights"
	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

type world struct {
	*testkit.World
	t                               *testing.T
	school, term, level             int64
	stream, maths, english          int64 // the stream the learner is in, and two subjects
	classTeacher, teacher, stranger int64
	learner, other                  int64
}

func (w world) id(query string, args ...any) int64 {
	w.t.Helper()
	var id int64
	if err := w.Pool.QueryRow(context.Background(), query, args...).Scan(&id); err != nil {
		w.t.Fatalf("%s: %v", query, err)
	}
	return id
}

func (w world) exec(query string, args ...any) {
	w.t.Helper()
	if _, err := w.Pool.Exec(context.Background(), query, args...); err != nil {
		w.t.Fatalf("%s: %v", query, err)
	}
}

func setup(t *testing.T) world {
	t.Helper()
	k := testkit.New(t)
	w := world{World: k, t: t, school: k.School("Remark School")}
	w.term = k.Term(w.school)
	w.classTeacher = k.Person("teacher", "class_teacher", w.school)
	w.teacher = k.Person("teacher", "subject_teacher", w.school)
	w.stranger = k.Person("teacher", "subject_teacher", w.school)
	w.learner = k.Person("student", "student", w.school)
	w.other = k.Person("student", "student", w.school)
	w.stream = k.Class(w.school, w.classTeacher)
	w.level = w.id(`UPDATE classes_class SET is_stream = true WHERE id = $1 RETURNING class_level_id`, w.stream)
	k.Enrol(w.stream, w.learner)
	k.Enrol(w.stream, w.other)
	w.maths = w.id(`INSERT INTO curriculum_subject (name) VALUES ($1) RETURNING id`, fmt.Sprintf("Mathematics R%d", w.school))
	w.english = w.id(`INSERT INTO curriculum_subject (name) VALUES ($1) RETURNING id`, fmt.Sprintf("English R%d", w.school))
	t.Cleanup(func() {
		both := []int64{w.maths, w.english}
		w.exec(`DELETE FROM study_squads WHERE class_id = $1`, w.stream)
		w.exec(`DELETE FROM project_teams WHERE activity_id IN (SELECT id FROM learning_activities WHERE subject_id = ANY($1))`, both)
		w.exec(`DELETE FROM activity_attempts WHERE activity_id IN (SELECT id FROM learning_activities WHERE subject_id = ANY($1))`, both)
		w.exec(`DELETE FROM learning_activities WHERE subject_id = ANY($1)`, both)
		w.exec(`DELETE FROM assessment_rubrics WHERE institution_id = $1`, w.school)
		w.exec(`DELETE FROM exercises WHERE subject_id = ANY($1)`, both)
		w.exec(`DELETE FROM grading_graderecord WHERE submission_id IN (SELECT id FROM assessments_submission WHERE student_id = ANY($1))`, []int64{w.learner, w.other})
		w.exec(`DELETE FROM assessments_submission WHERE student_id = ANY($1)`, []int64{w.learner, w.other})
		w.exec(`DELETE FROM assessments_assessment WHERE created_by_id = ANY($1)`, []int64{w.teacher, w.stranger, w.classTeacher})
		w.exec(`DELETE FROM curriculum_topic WHERE subject_id = ANY($1)`, both)
		w.exec(`DELETE FROM curriculum_subject WHERE id = ANY($1)`, both)
	})
	return w
}

func (w world) topic(subject int64) int64 {
	return w.id(`INSERT INTO curriculum_topic (name, "order", class_level_id, subject_id) VALUES ('Fractions', 1, $1, $2) RETURNING id`, w.level, subject)
}

// assignment is a piece of work set by a teacher and handed in days from today.
func (w world) assignment(by, subject, learner int64, days int) int64 {
	a := w.id(`INSERT INTO assessments_assessment (type, source, max_score, created_at, created_by_id, instructions, is_published, title, topic_id, builder_config)
		VALUES ('assignment', 'teacher', 20, now(), $1, 'Do it.', true, 'Sharing bread', $2, '{}') RETURNING id`, by, w.topic(subject))
	return w.id(`INSERT INTO assessments_submission (status, submitted_at, answers_data, assessment_id, student_id)
		VALUES ('submitted', now() + $1::int * interval '1 day', '{}', $2, $3) RETURNING id`, days, a, learner)
}

func (w world) activity(kind string, by, subject int64) int64 {
	version := w.id(`SELECT id FROM curriculum_curriculumversion ORDER BY id LIMIT 1`)
	rubric := w.id(`INSERT INTO assessment_rubrics (title, origin, institution_id) VALUES ('Reasons', 'school_formative', $1) RETURNING id`, w.school)
	return w.id(`INSERT INTO learning_activities (kind, title, curriculum_version_id, class_level_id, subject_id, origin, institution_id, status, published_at, created_by, scenario, rubric_id)
		VALUES ($1, 'Maize or beans?', $2, $3, $4, 'school', $5, 'published', now(), $6, 'A farmer chooses.', $7) RETURNING id`, kind, version, w.level, subject, w.school, by, rubric)
}

func (w world) supported(teacher, subject, learner int64) bool {
	w.t.Helper()
	got, err := reportrights.Supported(context.Background(), w.Pool, reportrights.Scope{Teacher: teacher, Class: w.stream, Subject: subject, Term: w.term}, []int64{learner})
	if err != nil {
		w.t.Fatal(err)
	}
	return got[learner]
}

// Edwin, 30 Dec 2026: a teacher writes on the report cards of the learners who have taken assignments, projects,
// exercises or a Study Squad of the subject they supported them in, strictly.
func TestATeacherSupportsALearnerThroughTheSubjectsWork(t *testing.T) {
	kinds := map[string]func(w world){
		"an assignment they set": func(w world) { w.assignment(w.teacher, w.maths, w.learner, 0) },
		"an assignment they marked": func(w world) {
			sub := w.assignment(w.classTeacher, w.maths, w.learner, 0)
			w.exec(`INSERT INTO grading_graderecord (score, teacher_feedback, graded_at, submission_id, marked_by_id) VALUES (12, '', now(), $1, $2)`, sub, w.teacher)
		},
		"an exercise": func(w world) {
			version := w.id(`SELECT id FROM curriculum_curriculumversion ORDER BY id LIMIT 1`)
			e := w.id(`INSERT INTO exercises (title, curriculum_version_id, class_level_id, subject_id, topic_id, difficulty, origin, institution_id, status, published_at, created_by)
				VALUES ('Halves', $1, $2, $3, $4, 'foundation', 'school', $5, 'published', now(), $6) RETURNING id`, version, w.level, w.maths, w.topic(w.maths), w.school, w.teacher)
			w.exec(`INSERT INTO exercise_attempts (exercise_id, learner_id, answers, results, score, max_score, checked, submitted_at) VALUES ($1, $2, '{}', '[]', 1, 1, true, now())`, e, w.learner)
		},
		"an activity": func(w world) {
			w.exec(`INSERT INTO activity_attempts (activity_id, learner_id, status, submitted_at, submissions) VALUES ($1, $2, 'submitted', now(), 1)`,
				w.activity("integration", w.teacher, w.maths), w.learner)
		},
		"a group's project": func(w world) {
			p := w.activity("project", w.teacher, w.maths)
			attempt := w.id(`INSERT INTO activity_attempts (activity_id, learner_id, status) VALUES ($1, $2, 'in_progress') RETURNING id`, p, w.learner)
			team := w.id(`INSERT INTO project_teams (activity_id, name, status, created_by, final_submitted_at) VALUES ($1, 'Group A', 'final_submitted', $2, now()) RETURNING id`, p, w.teacher)
			w.exec(`INSERT INTO project_team_members (team_id, learner_id, attempt_id) VALUES ($1, $2, $3)`, team, w.learner, attempt)
		},
		"a Study Squad they look after": func(w world) { w.squad(w.teacher, w.maths, w.learner) },
	}
	for name, give := range kinds {
		t.Run(name, func(t *testing.T) {
			w := setup(t)
			if w.supported(w.teacher, w.maths, w.learner) {
				t.Fatal("nothing is supported before any work")
			}
			give(w)
			if !w.supported(w.teacher, w.maths, w.learner) {
				t.Error("the teacher supported this learner in Mathematics")
			}
			if w.supported(w.teacher, w.english, w.learner) {
				t.Error("Mathematics work is no support in English")
			}
			if w.supported(w.teacher, w.maths, w.other) {
				t.Error("a classmate who took none of it isn't supported")
			}
			if w.supported(w.stranger, w.maths, w.learner) {
				t.Error("another teacher of the school didn't support this learner")
			}
		})
	}
}

func (w world) squad(by, subject, learner int64) {
	id := w.id(`INSERT INTO study_squads (slug, name, class_id, topic_id, created_by, moderator_id) VALUES ('remarks-' || $1::bigint, 'Fractions', $1, $2, $3, $3) RETURNING id`,
		w.stream, w.topic(subject), by)
	w.exec(`INSERT INTO study_squad_members (squad_id, user_id, member_key, display_name) VALUES ($1, $2, 'u' || $2::bigint, 'Member')`, id, learner)
}

func TestWorkOfAnotherTermOrNotHandedInIsNoSupport(t *testing.T) {
	w := setup(t)
	w.assignment(w.teacher, w.maths, w.learner, -90)
	w.exec(`INSERT INTO activity_attempts (activity_id, learner_id, status) VALUES ($1, $2, 'in_progress')`, w.activity("integration", w.teacher, w.maths), w.learner)
	if w.supported(w.teacher, w.maths, w.learner) {
		t.Error("last term's work and work not handed in say nothing about this term")
	}
}

func TestTheClassTeacherIsTheOneOfTheLearnersStream(t *testing.T) {
	w := setup(t)
	subjectClass := w.Class(w.school, w.teacher)
	w.Enrol(subjectClass, w.learner)
	elsewhere := w.Class(w.school, w.stranger)
	w.exec(`UPDATE classes_class SET is_stream = true WHERE id = $1`, elsewhere)
	card := w.id(`INSERT INTO grading_reportcard (institution_id, student_id, term_id, is_published, generated_at) VALUES ($1, $2, $3, false, now()) RETURNING id`, w.school, w.learner, w.term)
	t.Cleanup(func() { w.exec(`DELETE FROM grading_reportcard WHERE id = $1`, card) })
	for name, c := range map[string]struct {
		who  int64
		want bool
	}{
		"the stream's class teacher":                   {w.classTeacher, true},
		"the teacher of another class the learner has": {w.teacher, false},
		"the class teacher of another stream":          {w.stranger, false},
	} {
		got, err := reportrights.IsClassTeacher(t.Context(), w.Pool, card, c.who)
		if err != nil || got != c.want {
			t.Errorf("%s: %v %v, want %v", name, got, err, c.want)
		}
	}
}
