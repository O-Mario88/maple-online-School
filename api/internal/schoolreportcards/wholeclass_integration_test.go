package schoolreportcards_test

import (
	"context"
	"fmt"
	"net/http"
	"slices"
	"strings"
	"testing"
)

// streamed is setup's school with its class made a stream whose subjects each have a class of their own: Mathematics
// and English for both learners, and Art for Amy alone.
type streamed struct {
	world
	mathsClass, englishClass, artClass, art, englishTeacher int64
}

func setupStream(t *testing.T) streamed {
	t.Helper()
	s := streamed{world: setup(t)}
	ctx := t.Context()
	if _, err := s.Pool.Exec(ctx, `UPDATE classes_class SET is_stream = true WHERE id = $1`, s.class); err != nil {
		t.Fatal(err)
	}
	if _, err := s.Pool.Exec(ctx, `DELETE FROM scheduling_timetableslot WHERE assigned_class_id = $1`, s.class); err != nil {
		t.Fatal(err)
	}
	s.art = scalar[int64](t, s.World, `INSERT INTO curriculum_subject (name) VALUES ($1) RETURNING id`, fmt.Sprintf("Art %d", s.school))
	s.englishTeacher = s.Person("teacher", "subject_teacher", s.school)
	subjectClass := func(subject, teacher int64, learners ...int64) int64 {
		id := s.Class(s.school, teacher)
		if _, err := s.Pool.Exec(ctx, `WITH offered AS (INSERT INTO institutions_institutionsubject (is_offered, custom_name, institution_id, subject_id)
			VALUES (true, '', $2, $3) RETURNING id)
			UPDATE classes_class c SET institution_subject_id = offered.id, class_level_id = st.class_level_id, stream_id = st.id
			FROM offered, classes_class st WHERE c.id = $1 AND st.id = $4`, id, s.school, subject, s.class); err != nil {
			t.Fatal(err)
		}
		for _, l := range learners {
			s.Enrol(id, l)
		}
		return id
	}
	s.mathsClass = subjectClass(s.maths, s.mathsTeacher, s.amy, s.ben)
	s.englishClass = subjectClass(s.eng, s.englishTeacher, s.amy, s.ben)
	s.artClass = subjectClass(s.art, s.englishTeacher, s.amy)
	t.Cleanup(func() {
		for _, q := range []string{
			`DELETE FROM grading_subjectgrade WHERE subject_id = $1`,
			`UPDATE classes_class SET institution_subject_id = NULL WHERE institution_subject_id IN (SELECT id FROM institutions_institutionsubject WHERE institution_id = $2 AND $1::bigint > 0)`,
			`DELETE FROM institutions_institutionsubject WHERE institution_id = $2 AND $1::bigint > 0`,
			`DELETE FROM curriculum_subject WHERE id = $1`,
		} {
			args := []any{s.art}
			if strings.Contains(q, "$2") {
				args = append(args, s.school)
			}
			if _, err := s.Pool.Exec(context.Background(), q, args...); err != nil {
				t.Errorf("cleanup: %v", err)
			}
		}
	})
	return s
}

// give saves a mark in a class as the person who enters it.
func (s streamed) give(t *testing.T, who, class, subject, student int64, mark float64) map[string]any {
	t.Helper()
	return s.call(t, who, http.MethodPut, "marks/", map[string]any{"term": s.term, "class": class, "subject": subject,
		"marks": []map[string]any{{"student": student, "mark": mark}}}, http.StatusOK)
}

func (s streamed) signAt(t *testing.T, who, class int64, step string, want int) map[string]any {
	t.Helper()
	return s.call(t, who, http.MethodPost, "signoffs/", map[string]any{"term": s.term, "class": class, "step": step}, want)
}

func (s streamed) card(t *testing.T, who, class, student int64) map[string]any {
	t.Helper()
	return s.call(t, who, http.MethodGet, fmt.Sprintf("cards/%d/?term=%d&class=%d", student, s.term, class), nil, http.StatusOK)
}

func marksOn(t *testing.T, card map[string]any) []float64 {
	t.Helper()
	out := []float64{}
	for _, x := range list(t, card["subjects"]) {
		out = append(out, x["mark"].(float64))
	}
	slices.Sort(out)
	return out
}

func (s streamed) allMarks(t *testing.T) {
	t.Helper()
	s.give(t, s.mathsTeacher, s.mathsClass, s.maths, s.amy, 90)
	s.give(t, s.mathsTeacher, s.mathsClass, s.maths, s.ben, 60)
	s.give(t, s.englishTeacher, s.englishClass, s.eng, s.amy, 80)
	s.give(t, s.englishTeacher, s.englishClass, s.eng, s.ben, 70)
	s.give(t, s.englishTeacher, s.artClass, s.art, s.amy, 70)
}

func TestAStreamsReportCardCarriesEverySubjectItsLearnersTake(t *testing.T) {
	s := setupStream(t)
	s.give(t, s.mathsTeacher, s.mathsClass, s.maths, s.amy, 90)
	s.give(t, s.mathsTeacher, s.mathsClass, s.maths, s.ben, 60)

	// One subject's class doesn't approve or publish a card on its own: it would go out with that subject alone.
	refused := s.signAt(t, s.head, s.mathsClass, "moderation", http.StatusConflict)
	if refused["code"] != "whole_class" || !strings.Contains(refused["detail"].(string), "Primary 4A") {
		t.Fatalf("approving one subject's class: %v", refused)
	}
	s.call(t, s.head, http.MethodPost, "publish/", map[string]any{"term": s.term, "class": s.mathsClass}, http.StatusConflict)

	// The stream waits for every subject, and says which.
	refused = s.signAt(t, s.head, s.class, "moderation", http.StatusConflict)
	if refused["code"] != "marks_missing" || !strings.Contains(refused["detail"].(string), "English") || strings.Contains(refused["detail"].(string), "Mathematics") {
		t.Fatalf("approving before English is marked: %v", refused)
	}
	s.allMarks(t)
	page := s.call(t, s.head, http.MethodGet, fmt.Sprintf("?term=%d&class=%d&subject=%d", s.term, s.class, s.art), nil, http.StatusOK)
	if len(list(t, page["subjects"])) != 3 || len(list(t, page["learners"])) != 1 {
		t.Fatalf("the stream's subjects, and who takes Art: %v, %v", page["subjects"], page["learners"])
	}

	s.signAt(t, s.head, s.class, "moderation", http.StatusOK)
	s.signAt(t, s.classTeacher, s.class, "class_teacher", http.StatusOK)
	s.signAt(t, s.head, s.class, "head_teacher", http.StatusOK)
	out := s.call(t, s.head, http.MethodPost, "publish/", map[string]any{"term": s.term, "class": s.class}, http.StatusOK)
	if out["published"] != 2.0 {
		t.Fatalf("published: %v", out)
	}
	amy, ben := s.card(t, s.head, s.class, s.amy), s.card(t, s.head, s.class, s.ben)
	if got := marksOn(t, amy); !slices.Equal(got, []float64{70, 80, 90}) || amy["average"] != 80.0 || amy["position"] != 1.0 || amy["size"] != 2.0 {
		t.Errorf("Amy's card: %v", amy)
	}
	if got := marksOn(t, ben); !slices.Equal(got, []float64{60, 70}) || ben["average"] != 65.0 || ben["position"] != 2.0 {
		t.Errorf("Ben's card: %v", ben)
	}

	// Opened from a subject's class, it still names whoever approved it.
	seen := s.card(t, s.mathsTeacher, s.mathsClass, s.amy)
	if fmt.Sprint(seen["teacher"], seen["head"]) != fmt.Sprint(amy["teacher"], amy["head"]) || seen["head"].(map[string]any)["name"] == "" {
		t.Errorf("signed by %v and %v, want %v and %v", seen["teacher"], seen["head"], amy["teacher"], amy["head"])
	}

	// Correcting it changes the mark where the subject's teacher keeps it, and keeps the other subjects.
	s.call(t, s.head, http.MethodPost, "corrections/", map[string]any{"term": s.term, "class": s.class, "subject": s.maths,
		"student": s.ben, "mark": 66, "reason": "Paper 2 was added up wrongly"}, http.StatusOK)
	if got := marksOn(t, s.card(t, s.head, s.class, s.ben)); !slices.Equal(got, []float64{66, 70}) {
		t.Errorf("Ben's corrected card: %v", got)
	}
}

func TestAMarkChangedInASubjectsClassTakesTheStreamsApprovalsBack(t *testing.T) {
	s := setupStream(t)
	s.allMarks(t)
	s.signAt(t, s.head, s.class, "moderation", http.StatusOK)
	s.signAt(t, s.classTeacher, s.class, "class_teacher", http.StatusOK)
	page := s.call(t, s.englishTeacher, http.MethodGet, fmt.Sprintf("?term=%d&class=%d", s.term, s.englishClass), nil, http.StatusOK)
	if len(list(t, page["signoffs"])) != 2 {
		t.Errorf("the English class shows where its stream stands: %v", page["signoffs"])
	}
	if out := s.give(t, s.englishTeacher, s.englishClass, s.eng, s.ben, 71); out["reopened"] != true {
		t.Fatalf("a mark changed after approval: %v", out)
	}
	s.signAt(t, s.head, s.class, "head_teacher", http.StatusConflict)
	page = s.call(t, s.head, http.MethodGet, fmt.Sprintf("?term=%d&class=%d", s.term, s.class), nil, http.StatusOK)
	if n := len(list(t, page["signoffs"])); n != 0 {
		t.Errorf("%d approvals still stand", n)
	}
}

func TestAMarkEnteredFromTheStreamIsTheSubjectsOneMark(t *testing.T) {
	s := setupStream(t)
	s.give(t, s.mathsTeacher, s.mathsClass, s.maths, s.amy, 90)
	s.give(t, s.head, s.class, s.maths, s.amy, 88)
	if n := scalar[int](t, s.World, `SELECT count(*) FROM grading_subjectgrade WHERE student_id = $1 AND term_id = $2`, s.amy, s.term); n != 1 {
		t.Fatalf("Amy has %d Mathematics marks", n)
	}
	page := s.call(t, s.mathsTeacher, http.MethodGet, fmt.Sprintf("?term=%d&class=%d", s.term, s.mathsClass), nil, http.StatusOK)
	if amy := learnerRow(t, page, s.amy); amy["mark"] != 88.0 {
		t.Errorf("the Mathematics teacher sees %v", amy)
	}
	// Ben doesn't take Art, so nobody can mark him in it.
	s.call(t, s.head, http.MethodPut, "marks/", map[string]any{"term": s.term, "class": s.class, "subject": s.art,
		"marks": []map[string]any{{"student": s.ben, "mark": 50}}}, http.StatusBadRequest)
}

func TestASubjectsTeacherReadsTheirOwnSubjectOnACard(t *testing.T) {
	s := setupStream(t)
	s.allMarks(t)
	if got := marksOn(t, s.card(t, s.mathsTeacher, s.mathsClass, s.amy)); !slices.Equal(got, []float64{90}) {
		t.Errorf("the Mathematics teacher reads %v", got)
	}
	if got := marksOn(t, s.card(t, s.classTeacher, s.class, s.amy)); len(got) != 3 {
		t.Errorf("the class teacher reads %v", got)
	}
}
