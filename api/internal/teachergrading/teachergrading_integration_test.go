package teachergrading

import (
	"context"
	"encoding/json"
	"net/http"
	"slices"
	"strconv"
	"testing"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/assignmentwork"
	"github.com/O-Mario88/maple-online-School/api/internal/site"
	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
	"github.com/O-Mario88/maple-online-School/api/internal/workband"
)

func TestTeacherGradingIndependentFlow(t *testing.T) {
	w := testkit.New(t)
	h := NewHandler(w.Pool, w.Auth.RequireUser)
	r := chi.NewRouter()
	h.Mount(r)
	w.Router = r

	teacher := w.Person("teacher", "", 0)
	student := w.Person("student", "", 0)

	// 1. Student gets 403 Forbidden.
	code, _ := w.Call(student, http.MethodGet, "/api/v1/teacher/grading/", nil)
	if code != http.StatusForbidden {
		t.Fatalf("student GET = %d, want 403", code)
	}

	// 2. Seed an assignment + submission owned directly by the independent teacher.
	ctx := context.Background()
	var assignmentID, submissionID int64
	if err := w.Pool.QueryRow(ctx, `
		INSERT INTO assessments_assessment (type, source, max_score, created_at, created_by_id, instructions, is_published, title)
		VALUES ('assignment', 'teacher', 100, now(), $1, 'Solve all quadratic equations showing clear steps.', true, 'Quadratic Equations – Problem Set 2')
		RETURNING id
	`, teacher).Scan(&assignmentID); err != nil {
		t.Fatal(err)
	}
	answers := `{"essay":"x^2 - 5x + 6 = 0 => (x-2)(x-3) = 0 => x = 2 or x = 3","filename":"Student_Work.pdf","avatar_key":"teacher-grading/amina.png"}`
	if err := w.Pool.QueryRow(ctx, `
		INSERT INTO assessments_submission (status, submitted_at, answers_data, assessment_id, student_id)
		VALUES ('submitted', now(), $1::jsonb, $2, $3)
		RETURNING id
	`, answers, assignmentID, student).Scan(&submissionID); err != nil {
		t.Fatal(err)
	}

	// A suggestion is a record the server keeps, never a field of the hand-in.
	if _, err := w.Pool.Exec(ctx, `INSERT INTO marking_suggestions (submission_id, suggested_score, source) VALUES ($1, 86, 'sample')`, submissionID); err != nil {
		t.Fatal(err)
	}

	// 3. GET returns assignment, ai_scored status, and 1 to_grade.
	code, raw := w.Call(teacher, http.MethodGet, "/api/v1/teacher/grading/", nil)
	if code != http.StatusOK {
		t.Fatalf("GET grading = %d %v", code, raw)
	}
	b, _ := json.Marshal(raw)
	var resp GradingResponse
	if err := json.Unmarshal(b, &resp); err != nil {
		t.Fatal(err)
	}
	if resp.Counts.ToGrade != 1 || len(resp.Submissions) != 1 || resp.Submissions[0].Status != "ai_scored" {
		t.Fatalf("unexpected initial grading response: %+v", resp)
	}
	// The learner's photo is served from the site's assets, where the seeder stores it.
	if got, want := resp.Submissions[0].AvatarURL, site.AssetPrefix+"teacher-grading/amina.png"; got != want {
		t.Fatalf("avatar_url = %q, want %q", got, want)
	}

	// 4. PUT saves grade, rubric breakdown, and quick comments.
	code, saved := w.Call(teacher, http.MethodPut, "/api/v1/teacher/grading/submissions/"+strconv.FormatInt(submissionID, 10)+"/", map[string]any{
		"score":          88,
		"feedback":       "Clear factorisation and neat layout.",
		"rubric_scores":  map[string]int{"correctness": 36, "method": 26, "communication": 18, "presentation": 8},
		"quick_comments": []string{"Great effort!", "Well done!"},
	})
	if code != http.StatusOK {
		t.Fatalf("PUT grade = %d %v", code, saved)
	}
	// Audit finding F-016: the learner is told, and the note opens the marked work.
	var title, body, link string
	if err := w.Pool.QueryRow(ctx, `SELECT title, body, link FROM inbox_notifications WHERE user_id = $1`, student).Scan(&title, &body, &link); err != nil {
		t.Fatalf("the learner's note about the mark: %v", err)
	}
	if want := "/learn/assignments/" + strconv.FormatInt(assignmentID, 10) + "/feedback"; body != "You got 88 out of 100." || link != want || title != "Marked: Quadratic Equations – Problem Set 2" {
		t.Errorf("the learner's note = %q %q %q", title, body, link)
	}
	var outboxType, outboxStatus string
	if err := w.Pool.QueryRow(ctx, `
		SELECT event_type, status FROM analytics_processing_events WHERE event_id = $1`,
		"grade-sub-"+strconv.FormatInt(submissionID, 10)).Scan(&outboxType, &outboxStatus); err != nil {
		t.Fatalf("expected mastery outbox event after saving grade: %v", err)
	}
	if outboxType != "assignment_graded" || outboxStatus != "pending" {
		t.Fatalf("unexpected outbox event: type=%q status=%q", outboxType, outboxStatus)
	}

	// 5. GET now shows 1 graded, 0 to_grade, persisted rubric_scores & quick_comments.
	code, raw = w.Call(teacher, http.MethodGet, "/api/v1/teacher/grading/?assignment="+strconv.FormatInt(assignmentID, 10), nil)
	if code != http.StatusOK {
		t.Fatalf("GET after grade = %d %v", code, raw)
	}
	b, _ = json.Marshal(raw)
	var after GradingResponse
	if err := json.Unmarshal(b, &after); err != nil {
		t.Fatal(err)
	}
	if after.Counts.Graded != 1 || after.Counts.ToGrade != 0 || after.Submissions[0].Status != "graded" {
		t.Fatalf("unexpected post-grade response: %+v", after)
	}
	if after.Submissions[0].RubricScores["correctness"] != 36 || len(after.Submissions[0].QuickComments) != 2 {
		t.Fatalf("rubric/quick comments not persisted: %+v", after.Submissions[0])
	}

	// Papers waiting to be marked keep the order they reached Maple, whatever time the learner gave.
	late := w.Person("student", "", 0)
	if _, err := w.Pool.Exec(ctx, `
		INSERT INTO assessments_submission (status, submitted_at, answers_data, assessment_id, student_id)
		VALUES ('submitted', now() - interval '3 days', '{}'::jsonb, $1, $2)
	`, assignmentID, late); err != nil {
		t.Fatal(err)
	}
	second := w.Person("student", "", 0)
	if _, err := w.Pool.Exec(ctx, `
		INSERT INTO assessments_submission (status, submitted_at, answers_data, assessment_id, student_id)
		VALUES ('submitted', now() - interval '5 days', '{}'::jsonb, $1, $2)
	`, assignmentID, second); err != nil {
		t.Fatal(err)
	}
	_, raw = w.Call(teacher, http.MethodGet, "/api/v1/teacher/grading/?assignment="+strconv.FormatInt(assignmentID, 10), nil)
	b, _ = json.Marshal(raw)
	var queue GradingResponse
	if err := json.Unmarshal(b, &queue); err != nil {
		t.Fatal(err)
	}
	if len(queue.Submissions) != 3 || queue.Submissions[0].StudentID != late || queue.Submissions[1].StudentID != second {
		t.Fatalf("queue order = %+v", queue.Submissions)
	}
}

// TestGradingStaysInItsSchool checks that the X-Maple-School header limits a two-school
// teacher's marking to the work set in that school's terms.
func TestGradingStaysInItsSchool(t *testing.T) {
	w := testkit.New(t)
	h := NewHandler(w.Pool, w.Auth.RequireUser)
	r := chi.NewRouter()
	h.Mount(r)
	w.Router = r
	ctx := context.Background()

	a := w.School("Grading A")
	b := w.School("Grading B")
	teacher := w.Person("teacher", "subject_teacher", a)
	if _, err := w.Pool.Exec(ctx, `INSERT INTO institutions_institutionmembership
		(role, status, joined_at, institution_id, user_id) VALUES ('subject_teacher', 'active', now(), $1, $2)`, b, teacher); err != nil {
		t.Fatal(err)
	}
	student := w.Person("student", "", 0)
	work := func(term any, title string) (assessment, submission int64) {
		t.Helper()
		if err := w.Pool.QueryRow(ctx, `
			INSERT INTO assessments_assessment (type, source, max_score, created_at, created_by_id, instructions, is_published, title, term_id)
			VALUES ('assignment', 'teacher', 100, now(), $1, '', true, $2, $3) RETURNING id`, teacher, title, term).Scan(&assessment); err != nil {
			t.Fatal(err)
		}
		if err := w.Pool.QueryRow(ctx, `
			INSERT INTO assessments_submission (status, submitted_at, answers_data, assessment_id, student_id)
			VALUES ('submitted', now(), '{}'::jsonb, $1, $2) RETURNING id`, assessment, student).Scan(&submission); err != nil {
			t.Fatal(err)
		}
		return assessment, submission
	}
	workA, _ := work(w.Term(a), "School A work")
	_, subB := work(w.Term(b), "School B work")
	own, _ := work(nil, "Own work")
	// Work set for a class belongs to the class's school, whether or not it was given a term.
	classWork, _ := work(nil, "Class work at A")
	if _, err := w.Pool.Exec(ctx, `INSERT INTO assessment_classes (assessment_id, class_id) VALUES ($1, $2)`, classWork, w.Class(a, teacher)); err != nil {
		t.Fatal(err)
	}

	list := func(headers map[string]string) []int64 {
		t.Helper()
		code, raw := w.CallWithHeaders(teacher, http.MethodGet, "/api/v1/teacher/grading/", nil, headers)
		if code != http.StatusOK {
			t.Fatalf("GET grading %v = %d %v", headers, code, raw)
		}
		var ids []int64
		for _, x := range raw["assignments"].([]any) {
			ids = append(ids, int64(x.(map[string]any)["id"].(float64)))
		}
		return ids
	}
	in := func(v string) map[string]string { return map[string]string{"X-Maple-School": v} }
	if got := list(nil); len(got) != 4 {
		t.Fatalf("no header lists all work, got %v", got)
	}
	if got := list(in(strconv.FormatInt(a, 10))); len(got) != 2 || !slices.Contains(got, workA) || !slices.Contains(got, classWork) {
		t.Fatalf("school A lists %v, want %d and %d", got, workA, classWork)
	}
	if got := list(in("personal")); len(got) != 1 || got[0] != own {
		t.Fatalf("personal lists %v, want only %d", got, own)
	}

	path := "/api/v1/teacher/grading/submissions/" + strconv.FormatInt(subB, 10) + "/"
	if code, _ := w.CallWithHeaders(teacher, http.MethodPut, path, map[string]any{"score": 50}, in(strconv.FormatInt(a, 10))); code != http.StatusNotFound {
		t.Fatalf("mark school B work from A = %d, want 404", code)
	}
	if code, _ := w.CallWithHeaders(teacher, http.MethodPut, path, map[string]any{"score": 50}, in(strconv.FormatInt(b, 10))); code != http.StatusOK {
		t.Fatalf("mark school B work from B = %d, want 200", code)
	}
}

// A learner's typed work and files, as the Assignment Workspace hands them in, reach the marking page.
func TestAHandInsFilesReachTheMarkingPage(t *testing.T) {
	got := parseAnswersData([]byte(`{"text":"Area is 100 m²","solution":"Area is **100** m^{2}","final_answer":"10 m","code":"print(1)","code_language":"Python 3","graph":"/g.png","filename":"Solution.docx",
		"files":[{"key":"scans","name":"Scanned pages.pdf","kind":"image","pages":2,"size_bytes":900}]}`))
	files := assignmentwork.SubmittedFiles(7, got.files)
	if got.answerText != "Area is 100 m²" || got.solution != "Area is **100** m^{2}" || got.finalAnswer != "10 m" || got.code != "print(1)" || got.codeLanguage != "Python 3" || got.graph != "/g.png" || len(files) != 1 ||
		files[0].Path != "/api/v1/teacher/submissions/7/files/scans" || files[0].Pages != 2 {
		t.Errorf("hand-in = %+v, files %+v", got, files)
	}
}

// The audit of 24 December 2026 (F-07) found the queue reading its "AI scored" status and suggested score from
// ai_suggested_score inside the learner's own hand-in, so a learner could hand in a wrong answer with a score on it
// and the teacher's page opened on that score. Whatever a hand-in holds, a suggestion is only what the server recorded.
func TestASuggestedScoreIsNeverReadFromTheHandIn(t *testing.T) {
	w := testkit.New(t)
	h := NewHandler(w.Pool, w.Auth.RequireUser)
	r := chi.NewRouter()
	h.Mount(r)
	w.Router = r
	ctx := context.Background()
	teacher := w.Person("teacher", "", 0)
	student := w.Person("student", "", 0)

	var assignmentID, submissionID int64
	if err := w.Pool.QueryRow(ctx, `
		INSERT INTO assessments_assessment (type, source, max_score, created_at, created_by_id, instructions, is_published, title)
		VALUES ('assignment', 'teacher', 20, now(), $1, 'Work out the profit.', true, 'Profit and loss') RETURNING id`, teacher).Scan(&assignmentID); err != nil {
		t.Fatal(err)
	}
	if err := w.Pool.QueryRow(ctx, `
		INSERT INTO assessments_submission (status, submitted_at, answers_data, assessment_id, student_id)
		VALUES ('submitted', now(), '{"text":"Profit is 50%","ai_suggested_score":20}'::jsonb, $1, $2) RETURNING id`, assignmentID, student).Scan(&submissionID); err != nil {
		t.Fatal(err)
	}

	queue := func() SubmissionItem {
		t.Helper()
		code, raw := w.Call(teacher, http.MethodGet, "/api/v1/teacher/grading/", nil)
		if code != http.StatusOK {
			t.Fatalf("GET grading = %d %v", code, raw)
		}
		b, _ := json.Marshal(raw)
		var resp GradingResponse
		if err := json.Unmarshal(b, &resp); err != nil || len(resp.Submissions) != 1 {
			t.Fatalf("queue = %+v, %v", resp, err)
		}
		return resp.Submissions[0]
	}

	if got := queue(); got.Status != "needs_review" || got.Suggested != nil || got.Score != nil {
		t.Fatalf("a score written into the hand-in reached the queue: status %q, suggested %v, score %v", got.Status, got.Suggested, got.Score)
	}

	if _, err := w.Pool.Exec(ctx, `INSERT INTO marking_suggestions (submission_id, suggested_score, source) VALUES ($1, 9, 'sample')`, submissionID); err != nil {
		t.Fatal(err)
	}
	if got := queue(); got.Status != "ai_scored" || got.Suggested == nil || *got.Suggested != 9 {
		t.Fatalf("the server's suggestion did not reach the queue: status %q, suggested %v", got.Status, got.Suggested)
	}
}

// The audit of 24 December 2026 (F-08) found that the rubric a teacher writes never reached the page they mark on.
func TestWorkIsMarkedAgainstTheTeachersOwnRubric(t *testing.T) {
	w := testkit.New(t)
	r := chi.NewRouter()
	NewHandler(w.Pool, w.Auth.RequireUser).Mount(r)
	w.Router = r
	ctx := context.Background()
	teacher, student := w.Person("teacher", "", 0), w.Person("student", "", 0)
	var work, sub int64
	if err := w.Pool.QueryRow(ctx, `INSERT INTO assessments_assessment (type, source, max_score, created_at, created_by_id, instructions, is_published, title)
		VALUES ('assignment', 'teacher', 20, now(), $1, 'x', true, 'Rubric') RETURNING id`, teacher).Scan(&work); err != nil {
		t.Fatal(err)
	}
	if _, err := w.Pool.Exec(ctx, `INSERT INTO assessment_rubric_lines (assessment_id, position, name, description, weight, levels)
		VALUES ($1, 1, 'Method', 'Shows the steps.', 60, 4), ($1, 2, 'Answer', '', 40, 3)`, work); err != nil {
		t.Fatal(err)
	}
	if err := w.Pool.QueryRow(ctx, `INSERT INTO assessments_submission (status, submitted_at, answers_data, assessment_id, student_id)
		VALUES ('submitted', now(), '{"text":"x"}', $1, $2) RETURNING id`, work, student).Scan(&sub); err != nil {
		t.Fatal(err)
	}

	_, page := w.Call(teacher, http.MethodGet, "/api/v1/teacher/grading/", nil)
	active, _ := page["active_assignment"].(map[string]any)
	lines, _ := active["rubric"].([]any)
	if len(lines) != 2 {
		t.Fatalf("rubric on the marking page = %v", active["rubric"])
	}
	first := lines[0].(map[string]any)
	if first["key"] != "c1" || first["name"] != "Method" || first["description"] != "Shows the steps." || first["max_marks"] != 12.0 {
		t.Errorf("first criterion = %v", first)
	}

	path := "/api/v1/teacher/grading/submissions/" + strconv.FormatInt(sub, 10) + "/"
	for name, tt := range map[string]struct {
		body map[string]any
		want int
	}{
		"more than a criterion carries": {map[string]any{"score": 18, "rubric_scores": map[string]int{"c1": 14, "c2": 4}}, http.StatusBadRequest},
		"a total that is not the sum":   {map[string]any{"score": 19, "rubric_scores": map[string]int{"c1": 12, "c2": 4}}, http.StatusBadRequest},
		"another rubric's criteria":     {map[string]any{"score": 18, "rubric_scores": map[string]int{"correctness": 18}}, http.StatusBadRequest},
	} {
		if code, out := w.Call(teacher, http.MethodPut, path, tt.body); code != tt.want {
			t.Errorf("%s: %d %v, want %d", name, code, out, tt.want)
		}
	}
	if code, out := w.Call(teacher, http.MethodPut, path, map[string]any{"score": 16, "rubric_scores": map[string]int{"c1": 12, "c2": 4}}); code != http.StatusOK {
		t.Errorf("marks that fit: %d %v", code, out)
	}

	// Work marked before the rubric was kept stays as it was marked, and may be corrected under the same criteria.
	if _, err := w.Pool.Exec(ctx, `UPDATE grading_graderecord SET rubric_scores = '{"correctness": 8, "method": 6, "communication": 4, "presentation": 2}' WHERE submission_id = $1`, sub); err != nil {
		t.Fatal(err)
	}
	old := map[string]int{"correctness": 7, "method": 6, "communication": 4, "presentation": 2}
	if code, out := w.Call(teacher, http.MethodPut, path, map[string]any{"score": 19, "rubric_scores": old, "reason": "Line 2."}); code != http.StatusOK {
		t.Errorf("a correction under the earlier criteria: %d %v", code, out)
	}
}

// The marking page calls a mark what the learner's page will: Uganda's words for a Ugandan class, KNEC's for a Kenyan one.
func TestTheMarkingPageUsesTheClassesOwnWords(t *testing.T) {
	w := testkit.New(t)
	r := chi.NewRouter()
	NewHandler(w.Pool, w.Auth.RequireUser).Mount(r)
	w.Router = r
	ctx := t.Context()
	for level, want := range map[string]string{"S1": "B (Very Good)", "Grade 7": "Exceeding Expectations"} {
		school := w.School("Words " + level)
		teacher := w.Person("teacher", "teacher", school)
		class := w.Class(school, teacher)
		if _, err := w.Pool.Exec(ctx, `UPDATE classes_class SET class_level_id = (SELECT cl.id FROM curriculum_classlevel cl
			JOIN curriculum_educationlevel el ON el.id = cl.level_id JOIN curriculum_curriculumtrack tr ON tr.id = el.track_id
			WHERE cl.name = $2 AND tr.code IN ('UG_CBC', 'KE_KICD_CBE') LIMIT 1) WHERE id = $1`, class, level); err != nil {
			t.Fatal(err)
		}
		if _, err := w.Pool.Exec(ctx, `WITH a AS (INSERT INTO assessments_assessment (type, source, max_score, created_at, created_by_id, instructions, is_published, title)
			VALUES ('assignment', 'teacher', 20, now(), $1, 'x', true, 'Words') RETURNING id)
			INSERT INTO assessment_classes (assessment_id, class_id) SELECT id, $2::bigint FROM a`, teacher, class); err != nil {
			t.Fatal(err)
		}
		_, page := w.Call(teacher, http.MethodGet, pathGrading, nil)
		raw, err := json.Marshal(page["active_assignment"])
		if err != nil {
			t.Fatal(err)
		}
		var active AssignmentSummary
		if err := json.Unmarshal(raw, &active); err != nil {
			t.Fatal(err)
		}
		if got := workband.For(active.Bands, 100*15.0/20).Label; got != want {
			t.Errorf("15 of 20 in %s = %q, want %q (bands %v)", level, got, want, active.Bands)
		}
	}
}
