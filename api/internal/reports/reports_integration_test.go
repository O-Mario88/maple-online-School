package reports

import (
	"context"
	"fmt"
	"net/http"
	"testing"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

const (
	marksURL    = "/api/v1/grading/subjects/"
	reportsURL  = "/api/v1/grading/reports/"
	generateURL = "/api/v1/grading/reports/generate/"
)

type termSetup struct {
	school, term, head, teacher, student, classmate, parent, class int64
}

func newWorld(t *testing.T) (*testkit.World, termSetup) {
	w := testkit.New(t)
	r := chi.NewRouter()
	NewHandler(NewPostgresStore(w.Pool), w.Ids, w.Auth.RequireUser).Mount(r)
	w.Router = r

	s := termSetup{school: w.School("Report School")}
	s.term = w.Term(s.school)
	s.head = w.Person("institution", "headteacher", s.school)
	s.teacher = w.Person("teacher", "class_teacher", s.school)
	s.student = w.Person("student", "student", s.school)
	s.classmate = w.Person("student", "student", s.school)
	s.parent = w.Person("parent", "parent", s.school)
	w.LinkParent(s.parent, s.student, "approved")
	s.class = w.Class(s.school, s.teacher)
	w.Enrol(s.class, s.student)
	w.Enrol(s.class, s.classmate)
	return w, s
}

func enterMarks(w *testkit.World, who int64, s termSetup, entries ...map[string]any) (int, map[string]any) {
	return w.Call(who, http.MethodPost, marksURL, map[string]any{"class": s.class, "term": s.term, "entries": entries})
}

func TestTermReportFromMarksToParents(t *testing.T) {
	w, s := newWorld(t)
	handIn(t, w, s.teacher, s.class, s.student)

	code, body := enterMarks(w, s.teacher, s,
		map[string]any{"student": s.student, "formative_score": "17", "summative_score": "68", "teacher_remarks": "Steady work"},
		map[string]any{"student": s.classmate, "formative_score": "9", "summative_score": "40"},
	)
	if code != http.StatusOK || body["saved"] != float64(2) {
		t.Fatalf("enter marks: %d %v", code, body)
	}

	_, page := w.Call(s.teacher, http.MethodGet, fmt.Sprintf("%s?class=%d", marksURL, s.class), nil)
	results, _ := page["results"].([]any)
	if len(results) != 2 {
		t.Fatalf("teacher should see 2 subject marks, got %v", page)
	}
	first := results[0].(map[string]any)
	if first["grade_letter"] == nil || first["total_score"] == nil {
		t.Fatalf("totals and grades should be worked out, got %v", first)
	}

	// Nothing is visible to the family before the report is published.
	if _, mine := w.Call(s.student, http.MethodGet, marksURL, nil); mine["count"] != float64(0) {
		t.Fatalf("student must not see marks before publication, got %v", mine)
	}

	code, gen := w.Call(s.teacher, http.MethodPost, generateURL, map[string]any{"class": s.class, "term": s.term})
	if code != http.StatusOK || gen["generated"] != float64(2) {
		t.Fatalf("generate: %d %v", code, gen)
	}
	_, drafts := w.Call(s.head, http.MethodGet, reportsURL, nil)
	var report int64
	for _, r := range drafts["results"].([]any) {
		row := r.(map[string]any)
		if row["student"] == float64(s.student) {
			report = int64(row["id"].(float64))
			if row["overall_score"] != "85.00" || row["overall_grade_letter"] != "A" {
				t.Fatalf("overall should be 85 (A), got %v", row)
			}
		}
	}
	if _, fam := w.Call(s.parent, http.MethodGet, reportsURL, nil); fam["count"] != float64(0) {
		t.Fatalf("parent must not see a draft report, got %v", fam)
	}

	// A teacher can add remarks but not publish.
	if code, _ := w.Call(s.teacher, http.MethodPatch, fmt.Sprintf("%s%d/", reportsURL, report), map[string]any{"class_teacher_remarks": "A good term."}); code != http.StatusOK {
		t.Fatalf("teacher remarks: %d", code)
	}
	if code, _ := w.Call(s.teacher, http.MethodPatch, fmt.Sprintf("%s%d/", reportsURL, report), map[string]any{"is_published": true}); code != http.StatusForbidden {
		t.Fatalf("teacher publishing: want 403, got %d", code)
	}
	// D-18: the single card publishes only once the class is signed off, as the Report Cards page requires.
	if code, body := w.Call(s.head, http.MethodPatch, fmt.Sprintf("%s%d/", reportsURL, report), map[string]any{"headteacher_remarks": "Well done.", "is_published": true}); code != http.StatusConflict {
		t.Fatalf("publishing before moderation and both approvals: want 409, got %d %v", code, body)
	}
	if _, fam := w.Call(s.parent, http.MethodGet, reportsURL, nil); fam["count"] != float64(0) {
		t.Fatalf("a refused publish leaves the card a draft, got %v", fam)
	}
	for _, step := range []string{"moderation", "class_teacher", "head_teacher"} {
		if _, err := w.Pool.Exec(context.Background(), `INSERT INTO school_report_signoffs (class_id, term_id, step, by_id) VALUES ($1, $2, $3, $4)`, s.class, s.term, step, s.head); err != nil {
			t.Fatal(err)
		}
	}
	if code, body := w.Call(s.head, http.MethodPatch, fmt.Sprintf("%s%d/", reportsURL, report), map[string]any{"headteacher_remarks": "Well done.", "is_published": true}); code != http.StatusOK || body["published_at"] == nil {
		t.Fatalf("head publishing: %d %v", code, body)
	}
	if n := w.Notes(s.parent, "report_card"); n != 1 {
		t.Errorf("publishing tells the parent once, got %d notices", n)
	}
	if code, _ := w.Call(s.head, http.MethodPatch, fmt.Sprintf("%s%d/", reportsURL, report), map[string]any{"is_published": true}); code != http.StatusOK || w.Notes(s.parent, "report_card") != 1 {
		t.Errorf("publishing again sends no second notice: %d", code)
	}

	// Now the family sees the report, with its subjects, and only theirs.
	code, card := w.Call(s.parent, http.MethodGet, fmt.Sprintf("%s%d/", reportsURL, report), nil)
	subjects, _ := card["subjects"].([]any)
	if code != http.StatusOK || card["class_teacher_remarks"] != "A good term." || len(subjects) != 1 {
		t.Fatalf("parent report: %d %v", code, card)
	}
	if _, mine := w.Call(s.student, http.MethodGet, reportsURL, nil); mine["count"] != float64(1) {
		t.Fatalf("student should see their published report, got %v", mine)
	}
	if _, theirs := w.Call(s.classmate, http.MethodGet, reportsURL, nil); theirs["count"] != float64(0) {
		t.Fatalf("classmate's report is unpublished, got %v", theirs)
	}

	// Published marks are locked.
	if code, body := enterMarks(w, s.teacher, s, map[string]any{"student": s.student, "formative_score": "20", "summative_score": "80"}); code != http.StatusConflict {
		t.Fatalf("changing marks after publication: want 409, got %d %v", code, body)
	}
}

func TestMarkRules(t *testing.T) {
	w, s := newWorld(t)
	stranger := w.Person("student", "student", s.school)
	outsider := w.Person("teacher", "class_teacher", w.School("Elsewhere"))

	cases := []struct {
		name  string
		who   int64
		entry map[string]any
		want  int
	}{
		{"formative above 20", s.teacher, map[string]any{"student": s.student, "formative_score": "21", "summative_score": "50"}, http.StatusBadRequest},
		{"summative above 80", s.teacher, map[string]any{"student": s.student, "formative_score": "10", "summative_score": "81"}, http.StatusBadRequest},
		{"student not in class", s.teacher, map[string]any{"student": stranger, "formative_score": "10", "summative_score": "50"}, http.StatusBadRequest},
		{"another school's teacher", outsider, map[string]any{"student": s.student, "formative_score": "10", "summative_score": "50"}, http.StatusNotFound},
		{"a student", s.student, map[string]any{"student": s.student, "formative_score": "20", "summative_score": "80"}, http.StatusNotFound},
		{"school leader", s.head, map[string]any{"student": s.student, "formative_score": "10", "summative_score": "50"}, http.StatusOK},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			if code, body := enterMarks(w, tc.who, s, tc.entry); code != tc.want {
				t.Fatalf("want %d, got %d %v", tc.want, code, body)
			}
		})
	}
}

// A term report card carries the learner's co-curricular record for that term, in the guideline's words beside the
// class teacher's remarks, never as a score (docs/curriculum-ncdc.md section 14, N8b). Another term's record stays off.
func TestTermReportCarriesTheCoCurricularRecord(t *testing.T) {
	w, s := newWorld(t)
	var other int64
	if err := w.Pool.QueryRow(t.Context(), `INSERT INTO scheduling_academicterm (start_date, end_date, is_active, institution_id, name)
		VALUES (current_date - 200, current_date - 120, false, $1, 'Term 1') RETURNING id`, s.school).Scan(&other); err != nil {
		t.Fatal(err)
	}
	var club int64
	if err := w.Pool.QueryRow(t.Context(), `INSERT INTO co_curricular_activities (institution_id, kind, club_area, name)
		VALUES ($1, 'club', 'environment', 'Environment Club') RETURNING id`, s.school).Scan(&club); err != nil {
		t.Fatal(err)
	}
	for term, comment := range map[int64]string{s.term: "Led the tree planting.", other: "Another term."} {
		if _, err := w.Pool.Exec(t.Context(), `INSERT INTO co_curricular_records
			(activity_id, learner_id, term_id, attendance, participation, interest, teamwork, initiative, skills, conduct, comment, assessed_by)
			VALUES ($1, $2, $3, 'excellent', 'active', 'high', 'outstanding', 'frequently', 'good', 'exemplary', $4, $5)`,
			club, s.student, term, comment, s.teacher); err != nil {
			t.Fatal(err)
		}
	}
	enterMarks(w, s.teacher, s, map[string]any{"student": s.student, "formative_score": "17", "summative_score": "68"})
	if code, gen := w.Call(s.teacher, http.MethodPost, generateURL, map[string]any{"class": s.class, "term": s.term}); code != http.StatusOK {
		t.Fatalf("generate: %d %v", code, gen)
	}
	_, drafts := w.Call(s.head, http.MethodGet, fmt.Sprintf("%s?student=%d", reportsURL, s.student), nil)
	report := int64(drafts["results"].([]any)[0].(map[string]any)["id"].(float64))

	code, card := w.Call(s.head, http.MethodGet, fmt.Sprintf("%s%d/", reportsURL, report), nil)
	records, _ := card["co_curricular"].([]any)
	if code != http.StatusOK || len(records) != 1 {
		t.Fatalf("the card carries this term's record only: %d %v", code, card["co_curricular"])
	}
	record := records[0].(map[string]any)
	words, _ := record["words"].([]any)
	if record["activity_name"] != "Environment Club" || record["comment"] != "Led the tree planting." || len(words) != 7 {
		t.Fatalf("the record is the patron's words and comment: %v", record)
	}
	for _, field := range []string{"score", "grade", "mark"} {
		if _, ok := record[field]; ok {
			t.Errorf("a co-curricular record never holds a %s: %v", field, record)
		}
	}
}

// The page and Report Cards grade a primary class alike: 92 is Maple's A+, where Uganda's lower secondary scale says A*.
func TestAPrimaryClassIsGradedOnThePrimaryScale(t *testing.T) {
	w, s := newWorld(t)
	if _, err := w.Pool.Exec(t.Context(), `UPDATE classes_class SET class_level_id = $2 WHERE id = $1`, s.class, w.ClassLevelNamed("P5")); err != nil {
		t.Fatal(err)
	}
	if code, body := enterMarks(w, s.teacher, s, map[string]any{"student": s.student, "formative_score": "20", "summative_score": "72"}); code != http.StatusOK {
		t.Fatalf("enter marks: %d %v", code, body)
	}
	var letter string
	if err := w.Pool.QueryRow(t.Context(), `SELECT grade_letter FROM grading_subjectgrade WHERE student_id = $1 AND assigned_class_id = $2`, s.student, s.class).Scan(&letter); err != nil {
		t.Fatal(err)
	}
	if letter != "A+" {
		t.Errorf("92 in P5 is graded %s", letter)
	}
}

func TestMarksEnteredByATeacherAreGradedOnTheSchoolsOwnScale(t *testing.T) {
	w, s := newWorld(t)
	ctx := t.Context()
	level := w.ClassLevelNamed("S3")
	if _, err := w.Pool.Exec(ctx, `UPDATE classes_class SET class_level_id = $2 WHERE id = $1`, s.class, level); err != nil {
		t.Fatal(err)
	}
	var scale int64
	if err := w.Pool.QueryRow(ctx, `INSERT INTO school_grading_scales (institution_id, education_level_id, name, kind, pass_mark, is_active)
		SELECT $1, cl.level_id, 'Our O-Level Scale', 'letters', 50, true FROM curriculum_classlevel cl WHERE cl.id = $2 RETURNING id`,
		s.school, level).Scan(&scale); err != nil {
		t.Fatal(err)
	}
	if _, err := w.Pool.Exec(ctx, `INSERT INTO school_grading_bands (scale_id, position, label, min_score, max_score, descriptor) VALUES
		($1, 1, 'A+', 91, 100, 'Exceptional'), ($1, 2, 'A', 80, 90, 'Exceeding'), ($1, 3, 'B', 65, 79, 'Satisfactory'),
		($1, 4, 'C', 50, 64, 'Elementary'), ($1, 5, 'D', 0, 49, 'Developing')`, scale); err != nil {
		t.Fatal(err)
	}

	// 17 + 51 is 68: a C on Uganda's NCDC scale, a B on this school's. 20 + 72 is 92: A* on NCDC, A+ here.
	if code, body := enterMarks(w, s.teacher, s,
		map[string]any{"student": s.student, "formative_score": "17", "summative_score": "51"},
		map[string]any{"student": s.classmate, "formative_score": "20", "summative_score": "72"},
	); code != http.StatusOK {
		t.Fatalf("enter marks: %d %v", code, body)
	}
	grade := func(student int64) (letter, descriptor string) {
		if err := w.Pool.QueryRow(ctx, `SELECT grade_letter, descriptor FROM grading_subjectgrade WHERE student_id = $1 AND assigned_class_id = $2`,
			student, s.class).Scan(&letter, &descriptor); err != nil {
			t.Fatal(err)
		}
		return letter, descriptor
	}
	if letter, descriptor := grade(s.student); letter != "B" || descriptor != "Satisfactory" {
		t.Fatalf("68 on the school's scale: %s %s", letter, descriptor)
	}
	if letter, _ := grade(s.classmate); letter != "A+" {
		t.Fatalf("92 on the school's scale: %s", letter)
	}

	if code, gen := w.Call(s.teacher, http.MethodPost, generateURL, map[string]any{"class": s.class, "term": s.term}); code != http.StatusOK {
		t.Fatalf("generate: %d %v", code, gen)
	}
	_, drafts := w.Call(s.head, http.MethodGet, reportsURL, nil)
	for _, r := range drafts["results"].([]any) {
		if row := r.(map[string]any); row["student"] == float64(s.student) && row["overall_grade_letter"] != "B" {
			t.Fatalf("the draft card's overall grade is the school's too: %v", row)
		}
	}
}
