package teachergrading

import (
	"context"
	"encoding/json"
	"net/http"
	"strconv"
	"testing"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/site"
	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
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
	answers := `{"essay":"x^2 - 5x + 6 = 0 => (x-2)(x-3) = 0 => x = 2 or x = 3","filename":"Student_Work.pdf","ai_suggested_score":86,"avatar_key":"teacher-grading/amina.png"}`
	if err := w.Pool.QueryRow(ctx, `
		INSERT INTO assessments_submission (status, submitted_at, answers_data, assessment_id, student_id)
		VALUES ('submitted', now(), $1::jsonb, $2, $3)
		RETURNING id
	`, answers, assignmentID, student).Scan(&submissionID); err != nil {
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
