package reports

import (
	"context"
	"fmt"
	"net/http"
	"testing"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

func countOf(w *testkit.World, who int64, url string) int {
	_, page := w.Call(who, http.MethodGet, url, nil)
	n, _ := page["count"].(float64)
	return int(n)
}

// Acceptance audit A03: anyone on a school's staff read every learner's card and marks. A teacher reads those of the
// learners they teach, with their own subjects' marks; the class teacher and the school's leaders read all of them.
func TestATeacherReadsOnlyTheirOwnLearnersCardsAndMarks(t *testing.T) {
	w, s := newWorld(t)
	card, url := draftCard(t, w, s)
	subjectTeacher := w.Person("teacher", "subject_teacher", s.school)
	theirs := w.Class(s.school, subjectTeacher)
	w.Enrol(theirs, s.student)
	subject := scalar(t, w, `INSERT INTO curriculum_subject (name) VALUES ($1) RETURNING id`, fmt.Sprintf("Readers %d", s.student))
	offered := scalar(t, w, `INSERT INTO institutions_institutionsubject (is_offered, institution_id, subject_id) VALUES (true, $1, $2) RETURNING id`, s.school, subject)
	exec(t, w, `UPDATE classes_class SET institution_subject_id = $1 WHERE id = $2`, offered, theirs)
	t.Cleanup(func() {
		_, _ = w.Pool.Exec(context.Background(), `UPDATE classes_class SET institution_subject_id = NULL WHERE id = $1`, theirs)
		_, _ = w.Pool.Exec(context.Background(), `DELETE FROM institutions_institutionsubject WHERE id = $1`, offered)
		_, _ = w.Pool.Exec(context.Background(), `DELETE FROM curriculum_subject WHERE id = $1`, subject)
	})
	s2 := s
	s2.class = theirs
	if code, body := enterMarks(w, subjectTeacher, s2, map[string]any{"student": s.student, "formative_score": "10", "summative_score": "50"}); code != http.StatusOK {
		t.Fatalf("the subject's teacher enters a mark: %d %v", code, body)
	}

	for name, who := range map[string]struct{ id, cards, marks int64 }{
		"the head":                    {s.head, 2, 2},
		"the class teacher":           {s.teacher, 2, 2},
		"their subject teacher":       {subjectTeacher, 1, 1},
		"a teacher with no class":     {w.Person("teacher", "subject_teacher", s.school), 0, 0},
		"the registrar":               {w.Person("institution", "registrar", s.school), 0, 0},
		"a teacher at another school": {w.Person("teacher", "subject_teacher", w.School("Elsewhere")), 0, 0},
	} {
		if n := countOf(w, who.id, reportsURL); n != int(who.cards) {
			t.Errorf("%s lists %d cards, want %d", name, n, who.cards)
		}
		if n := countOf(w, who.id, marksURL); n != int(who.marks) {
			t.Errorf("%s lists %d marks, want %d", name, n, who.marks)
		}
		code, body := w.Call(who.id, http.MethodGet, url, nil)
		if who.cards == 0 {
			if code != http.StatusNotFound {
				t.Errorf("%s opens card %d = %d", name, card, code)
			}
			if code, _ := w.Call(who.id, http.MethodPatch, url, map[string]any{"class_teacher_remarks": "Hello"}); code != http.StatusNotFound {
				t.Errorf("%s writes on card %d = %d", name, card, code)
			}
			continue
		}
		if subjects, _ := body["subjects"].([]any); code != http.StatusOK || len(subjects) != int(who.marks) {
			t.Errorf("%s opens card %d = %d with %d subjects, want %d", name, card, code, len(subjects), who.marks)
		}
	}

	exec(t, w, `UPDATE institutions_institutionmembership SET status = 'inactive' WHERE user_id = $1`, subjectTeacher)
	if code, _ := w.Call(subjectTeacher, http.MethodGet, url, nil); code != http.StatusNotFound {
		t.Errorf("a teacher who has left opens the card = %d", code)
	}
}

func scalar(t *testing.T, w *testkit.World, sql string, args ...any) int64 {
	t.Helper()
	var id int64
	if err := w.Pool.QueryRow(t.Context(), sql, args...).Scan(&id); err != nil {
		t.Fatal(err)
	}
	return id
}

func exec(t *testing.T, w *testkit.World, sql string, args ...any) {
	t.Helper()
	if _, err := w.Pool.Exec(t.Context(), sql, args...); err != nil {
		t.Fatal(err)
	}
}
