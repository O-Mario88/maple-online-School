package schoolreportcards_test

import (
	"context"
	"crypto/ed25519"
	"fmt"
	"net/http"
	"strings"
	"testing"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/schoolreportcards"
	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

type world struct {
	*testkit.World
	school, head, classTeacher, mathsTeacher, outsider int64
	class, term                                        int64
	eng, maths                                         int64
	amy, ben                                           int64
	admAmy, admBen                                     string
	passport                                           ed25519.PublicKey
}

// fileLinks stands in for signed media links.
type fileLinks struct{}

func (fileLinks) File(id string) string { return "/media/" + id }

func scalar[T any](t *testing.T, w *testkit.World, query string, args ...any) T {
	t.Helper()
	var v T
	if err := w.Pool.QueryRow(t.Context(), query, args...).Scan(&v); err != nil {
		t.Fatal(err)
	}
	return v
}

// setup gives a primary school with its head, a class teacher, a Mathematics teacher, a homeroom class taught
// English (by its class teacher) and Mathematics, two learners with admission numbers, and a head at another school.
func setup(t *testing.T) world {
	t.Helper()
	w := testkit.New(t)
	public, private, err := ed25519.GenerateKey(nil)
	if err != nil {
		t.Fatal(err)
	}
	r := chi.NewRouter()
	w.Auth.Mount(r)
	schoolreportcards.NewHandler(w.Pool, w.Auth.RequireUser).WithPassportKey(private).WithFiles(fileLinks{}).Mount(r)
	w.Router = r
	s := world{World: w, passport: public}
	s.school = w.School("Report Card School")
	s.head = w.Person("teacher", "headteacher", s.school)
	s.classTeacher = w.Person("teacher", "class_teacher", s.school)
	s.mathsTeacher = w.Person("teacher", "subject_teacher", s.school)
	s.outsider = w.Person("teacher", "headteacher", w.School("Another Report Card School"))
	s.class = w.Class(s.school, s.classTeacher)
	level := w.ClassLevelNamed("P4")
	ctx := t.Context()
	if _, err := w.Pool.Exec(ctx, `UPDATE classes_class SET title = 'Primary 4A', class_level_id = $2 WHERE id = $1`, s.class, level); err != nil {
		t.Fatal(err)
	}
	s.term = w.Term(s.school)
	subject := func(name string) int64 {
		return scalar[int64](t, w, `INSERT INTO curriculum_subject (name) VALUES ($1) RETURNING id`, fmt.Sprintf("%s %d", name, s.school))
	}
	s.eng, s.maths = subject("English"), subject("Mathematics")
	lesson := func(subject, teacher int64, day int) {
		if _, err := w.Pool.Exec(ctx, `INSERT INTO scheduling_timetableslot (institution_id, term_id, assigned_class_id, subject_id, teacher_id,
			day_of_week, start_time, end_time, is_active, is_draft, label) VALUES ($1, $2, $3, $4, $5, $6, '08:00', '08:40', true, false, '')`,
			s.school, s.term, s.class, subject, teacher, day); err != nil {
			t.Fatal(err)
		}
	}
	lesson(s.eng, s.classTeacher, 0)
	lesson(s.maths, s.mathsTeacher, 1)
	learner := func(adm string) int64 {
		id := w.Person("student", "student", s.school)
		w.Enrol(s.class, id)
		if _, err := w.Pool.Exec(ctx, `INSERT INTO accounts_studentprofile (user_id, student_id_number, onboarding_status) VALUES ($1, $2, 'complete')
			ON CONFLICT (user_id) DO UPDATE SET student_id_number = EXCLUDED.student_id_number`, id, adm); err != nil {
			t.Fatal(err)
		}
		return id
	}
	// Admission numbers are unique across Maple, so each test school's carry its id.
	s.admAmy, s.admBen = fmt.Sprintf("P4A-%d-1", s.school), fmt.Sprintf("P4A-%d-2", s.school)
	s.amy, s.ben = learner(s.admAmy), learner(s.admBen)
	t.Cleanup(func() {
		ctx := context.Background()
		for _, q := range []string{
			`DELETE FROM school_report_stamps WHERE school_id = $1`,
			`DELETE FROM school_report_signoffs WHERE term_id IN (SELECT id FROM scheduling_academicterm WHERE institution_id = $1)`,
			`DELETE FROM grading_reportcard WHERE institution_id = $1`,
			`DELETE FROM grading_subjectgrade WHERE term_id IN (SELECT id FROM scheduling_academicterm WHERE institution_id = $1)`,
			`DELETE FROM scheduling_timetableslot WHERE institution_id = $1`,
		} {
			if _, err := w.Pool.Exec(ctx, q, s.school); err != nil {
				t.Errorf("cleanup: %v", err)
			}
		}
		if _, err := w.Pool.Exec(ctx, `DELETE FROM curriculum_subject WHERE id = ANY($1)`, []int64{s.eng, s.maths}); err != nil {
			t.Errorf("cleanup subjects: %v", err)
		}
	})
	return s
}

func (s world) path(rest string) string {
	return fmt.Sprintf("/api/v1/schools/%d/report-cards/%s", s.school, rest)
}

func (s world) call(t *testing.T, who int64, method, rest string, body any, want int) map[string]any {
	t.Helper()
	code, out := s.Call(who, method, s.path(rest), body)
	if code != want {
		t.Fatalf("%s %s: want %d, got %d %v", method, rest, want, code, out)
	}
	return out
}

func list(t *testing.T, v any) []map[string]any {
	t.Helper()
	raw, ok := v.([]any)
	if !ok {
		t.Fatalf("not a list: %v", v)
	}
	out := make([]map[string]any, 0, len(raw))
	for _, x := range raw {
		out = append(out, x.(map[string]any))
	}
	return out
}

func learnerRow(t *testing.T, page map[string]any, id int64) map[string]any {
	t.Helper()
	for _, l := range list(t, page["learners"]) {
		if int64(l["id"].(float64)) == id {
			return l
		}
	}
	t.Fatalf("learner %d not on the page: %v", id, page["learners"])
	return nil
}

func TestThePageListsTheClassesSubjectsAndLearners(t *testing.T) {
	s := setup(t)
	page := s.call(t, s.head, http.MethodGet, fmt.Sprintf("?term=%d&class=%d", s.term, s.class), nil, http.StatusOK)

	if c := page["class"].(map[string]any); c["name"] != "Primary 4A" {
		t.Fatalf("class: %v", c)
	}
	subjects := list(t, page["subjects"])
	if len(subjects) != 2 {
		t.Fatalf("the class is taught two subjects on its timetable: %v", subjects)
	}
	if sub := page["subject"].(map[string]any); int64(sub["id"].(float64)) != s.eng {
		t.Fatalf("the page opens on the first subject by name: %v", sub)
	}
	amy := learnerRow(t, page, s.amy)
	if amy["admission"] != s.admAmy || amy["status"] != "pending" || amy["mark"] != nil {
		t.Fatalf("a learner with no mark yet: %v", amy)
	}
	counts := page["counts"].(map[string]any)
	if counts["learners"] != 2.0 || counts["subjects"] != 2.0 || counts["pending"] != 2.0 || counts["submitted"] != 0.0 {
		t.Fatalf("counts: %v", counts)
	}
}

func TestMarksAreEnteredBySubjectAndGradedOnThePrimaryScale(t *testing.T) {
	s := setup(t)
	body := map[string]any{"term": s.term, "class": s.class, "subject": s.maths, "marks": []map[string]any{
		{"student": s.amy, "mark": 92, "comment": "Consistent and strong"},
		{"student": s.ben, "mark": 48},
	}}
	s.call(t, s.mathsTeacher, http.MethodPut, "marks/", body, http.StatusForbidden) // Amy has done none of their work yet
	s.handedIn(t, s.mathsTeacher, s.maths, s.amy)
	s.call(t, s.mathsTeacher, http.MethodPut, "marks/", body, http.StatusOK)

	page := s.call(t, s.head, http.MethodGet, fmt.Sprintf("?term=%d&class=%d&subject=%d", s.term, s.class, s.maths), nil, http.StatusOK)
	amy, ben := learnerRow(t, page, s.amy), learnerRow(t, page, s.ben)
	if amy["mark"] != 92.0 || amy["grade"] != "A+" || amy["status"] != "submitted" || amy["comment"] != "Consistent and strong" {
		t.Fatalf("Amy's Mathematics: %v", amy)
	}
	if ben["mark"] != 48.0 || ben["grade"] != "D" || ben["status"] != "needs_review" {
		t.Fatalf("a mark below the pass mark needs review: %v", ben)
	}
	counts := page["counts"].(map[string]any)
	if counts["submitted"] != 1.0 || counts["needs_review"] != 1.0 || counts["pending"] != 0.0 {
		t.Fatalf("counts: %v", counts)
	}

	// Without a subject asked for, the page opens on the one with the most marks.
	page = s.call(t, s.head, http.MethodGet, fmt.Sprintf("?term=%d&class=%d", s.term, s.class), nil, http.StatusOK)
	if sub := page["subject"].(map[string]any); int64(sub["id"].(float64)) != s.maths {
		t.Fatalf("the page opens on Mathematics, which has marks: %v", sub)
	}

	// English is a different mark for the same learner in the same class.
	page = s.call(t, s.head, http.MethodGet, fmt.Sprintf("?term=%d&class=%d&subject=%d", s.term, s.class, s.eng), nil, http.StatusOK)
	if l := learnerRow(t, page, s.amy); l["status"] != "pending" {
		t.Fatalf("Amy's English has no mark yet: %v", l)
	}
}

func TestOnlyTheSchoolsLeadersAndTheClassesTeachersEnterMarks(t *testing.T) {
	s := setup(t)
	mark := func(subject int64) map[string]any {
		return map[string]any{"term": s.term, "class": s.class, "subject": subject, "marks": []map[string]any{{"student": s.amy, "mark": 70}}}
	}
	s.call(t, s.mathsTeacher, http.MethodPut, "marks/", mark(s.eng), http.StatusForbidden)
	s.call(t, s.classTeacher, http.MethodPut, "marks/", mark(s.maths), http.StatusOK) // the class teacher keeps every subject
	s.call(t, s.head, http.MethodPut, "marks/", mark(s.eng), http.StatusOK)
	code, _ := s.Call(s.outsider, http.MethodGet, s.path(""), nil)
	if code != http.StatusForbidden {
		t.Fatalf("a head at another school: %d", code)
	}
	stranger := s.Person("student", "student", s.school)
	bad := map[string]any{"term": s.term, "class": s.class, "subject": s.eng, "marks": []map[string]any{{"student": stranger, "mark": 70}}}
	s.call(t, s.head, http.MethodPut, "marks/", bad, http.StatusBadRequest)
	over := map[string]any{"term": s.term, "class": s.class, "subject": s.eng, "marks": []map[string]any{{"student": s.amy, "mark": 101}}}
	s.call(t, s.head, http.MethodPut, "marks/", over, http.StatusBadRequest)
}

func TestMarksComeInAndGoOutAsCSV(t *testing.T) {
	s := setup(t)
	csv := fmt.Sprintf("Admission No,Name,Mark\n%s,,86\n%s,,58\n", s.admAmy, s.admBen)
	out := s.call(t, s.head, http.MethodPost, "marks/import/", map[string]any{"term": s.term, "class": s.class, "subject": s.maths, "csv": csv}, http.StatusOK)
	if out["saved"] != 2.0 {
		t.Fatalf("import: %v", out)
	}
	req, err := http.NewRequest(http.MethodGet, s.path(fmt.Sprintf("marks.csv?term=%d&class=%d&subject=%d", s.term, s.class, s.maths)), nil)
	if err != nil {
		t.Fatal(err)
	}
	code, text := s.Raw(s.head, req)
	if code != http.StatusOK || !strings.Contains(text, s.admAmy+",") || !strings.Contains(text, ",86,A,") {
		t.Fatalf("export: %d %q", code, text)
	}
	bad := fmt.Sprintf("Admission No,Mark\n%s,86\nP9Z-999,70\n", s.admAmy)
	s.call(t, s.head, http.MethodPost, "marks/import/", map[string]any{"term": s.term, "class": s.class, "subject": s.maths, "csv": bad}, http.StatusBadRequest)
}

// handedIn is an assignment in the subject that the teacher set and the learner handed in today.
func (s world) handedIn(t *testing.T, teacher, subject, learner int64) {
	t.Helper()
	topic := scalar[int64](t, s.World, `INSERT INTO curriculum_topic (name, "order", class_level_id, subject_id)
		SELECT 'Fractions', 1, class_level_id, $2 FROM classes_class WHERE id = $1 RETURNING id`, s.class, subject)
	work := scalar[int64](t, s.World, `INSERT INTO assessments_assessment (type, source, max_score, created_at, created_by_id, instructions, is_published, title, topic_id, builder_config)
		VALUES ('assignment', 'teacher', 20, now(), $1, 'Do it.', true, 'Sharing bread', $2, '{}') RETURNING id`, teacher, topic)
	scalar[int64](t, s.World, `INSERT INTO assessments_submission (status, submitted_at, answers_data, assessment_id, student_id)
		VALUES ('submitted', now(), '{}', $1, $2) RETURNING id`, work, learner)
	t.Cleanup(func() {
		for _, q := range []string{`DELETE FROM assessments_submission WHERE assessment_id = $1`, `DELETE FROM assessments_assessment WHERE id = $1`} {
			if _, err := s.Pool.Exec(context.Background(), q, work); err != nil {
				t.Errorf("cleanup: %v", err)
			}
		}
		if _, err := s.Pool.Exec(context.Background(), `DELETE FROM curriculum_topic WHERE id = $1`, topic); err != nil {
			t.Errorf("cleanup: %v", err)
		}
	})
}

// Edwin, 30 Dec 2026: a teacher comments only in the subject they supported the learner in. The class teacher still
// enters any subject's mark, and a mark saved again keeps the comment its own teacher wrote.
func TestACommentIsTheSubjectTeachersOwn(t *testing.T) {
	s := setup(t)
	s.handedIn(t, s.mathsTeacher, s.maths, s.amy)
	put := func(who int64, mark map[string]any, want int) {
		t.Helper()
		mark["student"] = s.amy
		s.call(t, who, http.MethodPut, "marks/", map[string]any{"term": s.term, "class": s.class, "subject": s.maths, "marks": []map[string]any{mark}}, want)
	}
	comment := func() any {
		t.Helper()
		page := s.call(t, s.head, http.MethodGet, fmt.Sprintf("?term=%d&class=%d&subject=%d", s.term, s.class, s.maths), nil, http.StatusOK)
		return learnerRow(t, page, s.amy)["comment"]
	}
	put(s.classTeacher, map[string]any{"mark": 80, "comment": "Not my subject"}, http.StatusForbidden)
	put(s.mathsTeacher, map[string]any{"mark": 80, "comment": "Shares fairly"}, http.StatusOK)
	put(s.classTeacher, map[string]any{"mark": 82}, http.StatusOK)
	if c := comment(); c != "Shares fairly" {
		t.Fatalf("a mark saved alone keeps the comment: %v", c)
	}
	put(s.classTeacher, map[string]any{"mark": 83, "comment": "Shares fairly"}, http.StatusOK) // sent back unchanged
	put(s.classTeacher, map[string]any{"mark": 83, "comment": ""}, http.StatusForbidden)       // nor may they wipe it
	put(s.mathsTeacher, map[string]any{"mark": 83, "comment": ""}, http.StatusOK)
	if c := comment(); c != "" {
		t.Fatalf("its own teacher may take it back: %v", c)
	}
	put(s.head, map[string]any{"mark": 83, "comment": "Entered for the teacher"}, http.StatusOK)
}
