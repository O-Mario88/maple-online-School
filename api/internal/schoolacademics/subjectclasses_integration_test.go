package schoolacademics

import (
	"context"
	"fmt"
	"net/http"
	"testing"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// taughtStream is a school with the stream S1 (its three learners, one of whom has left it) and a subject teacher.
type taughtStream struct {
	world
	stream, maths, biology, tutor int64
	learners                      []int64
}

func newTaughtStream(t *testing.T) taughtStream {
	w := newWorld(t)
	s := taughtStream{world: w}
	level := w.id(t, `SELECT id FROM curriculum_classlevel WHERE name = 'S1'`)
	s.maths = w.id(t, `SELECT id FROM curriculum_subject WHERE name = 'Mathematics'`)
	s.biology = w.id(t, `SELECT id FROM curriculum_subject WHERE name = 'Biology'`)
	s.stream = int64(w.must(t, w.head, http.MethodPost, w.url("streams/"), map[string]any{"name": "S1", "class_level_id": level, "teacher_id": w.teacher}, http.StatusCreated)["id"].(float64))
	s.tutor = w.Person("teacher", "subject_teacher", w.school)
	for range 3 {
		learner := w.Person("student", "student", w.school)
		w.Enrol(s.stream, learner)
		s.learners = append(s.learners, learner)
	}
	w.exec(t, `UPDATE classes_classenrollment SET status = 'suspended' WHERE enrolled_class_id = $1 AND student_id = $2`, s.stream, s.learners[2])
	t.Cleanup(func() {
		for _, q := range []string{
			`UPDATE classes_class SET institution_subject_id = NULL WHERE institution_id = $1`,
			`DELETE FROM institutions_institutionsubject WHERE institution_id = $1`,
		} {
			if _, err := w.Pool.Exec(context.Background(), q, w.school); err != nil {
				t.Errorf("cleanup: %v", err)
			}
		}
	})
	return s
}

func (s taughtStream) body(over map[string]any) map[string]any {
	b := map[string]any{"stream_id": s.stream, "subject_id": s.biology, "teacher_id": s.tutor, "all_learners": true}
	for k, v := range over {
		b[k] = v
	}
	return b
}

// Audit J01b: a school could make the stream S1 and offer Mathematics, and nothing could give the class its subject
// and teacher.
func TestASchoolGivesAStreamASubjectAndItsTeacher(t *testing.T) {
	s := newTaughtStream(t)
	made := s.must(t, s.head, http.MethodPost, s.url("subject-classes/"), s.body(nil), http.StatusCreated)
	class := int64(made["id"].(float64))

	row := named(s.must(t, s.head, http.MethodGet, s.url(""), nil, http.StatusOK)["subject_classes"], "Biology S1")
	if row == nil || row["stream"] != "S1" || row["subject"] != "Biology" || row["learners"] != float64(2) || row["curriculum"] == "" || int64(row["teacher_id"].(float64)) != s.tutor {
		t.Errorf("the page lists who teaches each subject to each stream, with the learners still in it: %v", row)
	}
	// The teacher has the class where they set work, on the stream's class level and the curriculum's subject.
	forms, err := dbgen.New(s.Pool).FormClasses(t.Context(), dbgen.FormClassesParams{TeacherID: s.tutor, Schools: []int64{s.school}})
	if err != nil || len(forms) != 1 || forms[0].ID != class || forms[0].SubjectID != s.biology {
		t.Errorf("the class is in the teacher's activity form: %+v %v", forms, err)
	}
	if n := s.Notes(s.tutor, "class_given"); n != 1 {
		t.Errorf("the teacher is told once: %d", n)
	}
	// A second one for the same stream and subject is refused; another subject, with no learners yet, is not.
	s.must(t, s.head, http.MethodPost, s.url("subject-classes/"), s.body(nil), http.StatusConflict)
	s.must(t, s.head, http.MethodPost, s.url("subject-classes/"), s.body(map[string]any{"subject_id": s.maths, "all_learners": false}), http.StatusCreated)
	if row := named(s.must(t, s.head, http.MethodGet, s.url(""), nil, http.StatusOK)["subject_classes"], "Mathematics S1"); row == nil || row["learners"] != float64(0) {
		t.Errorf("a class made without the stream's learners is empty: %v", row)
	}
}

func TestASubjectClassTakesOnlyTheSchoolsOwn(t *testing.T) {
	s := newTaughtStream(t)
	unchecked := s.Person("teacher", "subject_teacher", s.school)
	s.exec(t, `UPDATE accounts_user SET verified_at = NULL WHERE id = $1`, unchecked)
	elsewhere := s.Person("teacher", "subject_teacher", s.other)
	primary := s.id(t, `SELECT id FROM curriculum_subject WHERE name = 'Social Studies' LIMIT 1`)
	for name, over := range map[string]map[string]any{
		"a teacher Maple hasn't checked":   {"teacher_id": unchecked},
		"another school's teacher":         {"teacher_id": elsewhere},
		"a learner as its teacher":         {"teacher_id": s.learners[0]},
		"a subject S1 doesn't take":        {"subject_id": primary},
		"a stream that isn't the school's": {"stream_id": 999999999},
		"nothing chosen":                   {"stream_id": 0, "subject_id": 0, "teacher_id": 0},
	} {
		if code, out := s.Call(s.head, http.MethodPost, s.url("subject-classes/"), s.body(over)); code != http.StatusBadRequest {
			t.Errorf("%s: %d %v", name, code, out)
		}
	}
	for name, user := range map[string]int64{"a teacher": s.teacher, "a learner": s.learner, "another school's head": s.outsider} {
		if code, _ := s.Call(user, http.MethodPost, s.url("subject-classes/"), s.body(nil)); code != http.StatusForbidden {
			t.Errorf("%s made a subject class: %d", name, code)
		}
	}
}

func TestASubjectClassMovesToAnotherTeacher(t *testing.T) {
	s := newTaughtStream(t)
	class := s.must(t, s.head, http.MethodPost, s.url("subject-classes/"), s.body(nil), http.StatusCreated)["id"].(float64)
	at := s.url(fmt.Sprintf("subject-classes/%d/", int64(class)))
	s.must(t, s.head, http.MethodPatch, at, map[string]any{"teacher_id": s.teacher}, http.StatusOK)
	if got := s.id(t, `SELECT teacher_id FROM classes_class WHERE id = $1`, int64(class)); got != s.teacher {
		t.Errorf("the class is now %d's, want %d", got, s.teacher)
	}
	if n := s.Notes(s.teacher, "class_given"); n != 1 {
		t.Errorf("the new teacher is told: %d", n)
	}
	s.must(t, s.head, http.MethodPatch, at, map[string]any{"teacher_id": s.learner}, http.StatusBadRequest)
	// A stream is not a subject's class, and another school's class is not found.
	s.must(t, s.head, http.MethodPatch, s.url(fmt.Sprintf("subject-classes/%d/", s.stream)), map[string]any{"teacher_id": s.teacher}, http.StatusNotFound)
	if code, _ := s.Call(s.outsider, http.MethodPatch, at, map[string]any{"teacher_id": s.teacher}); code != http.StatusForbidden {
		t.Errorf("another school's head changed the teacher: %d", code)
	}
}
