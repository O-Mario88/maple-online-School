package teachergrading

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"testing"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

// The wording is compared only where the teacher asked for it, and the marks are left as they were.
func TestSharedWordingIsShownToATeacherWhoAsked(t *testing.T) {
	w := testkit.New(t)
	r := chi.NewRouter()
	NewHandler(w.Pool, w.Auth.RequireUser).Mount(r)
	w.Router = r
	ctx := context.Background()
	teacher := w.Person("teacher", "", 0)
	var work int64
	if err := w.Pool.QueryRow(ctx, `INSERT INTO assessments_assessment (type, source, max_score, created_at, created_by_id, instructions, is_published, title)
		VALUES ('assignment', 'teacher', 20, now(), $1, 'Which garden is largest?', true, 'The garden') RETURNING id`, teacher).Scan(&work); err != nil {
		t.Fatal(err)
	}
	same := "A square garden uses the fencing best because **every side** is the same length, so the area grows fastest when the length and the width are equal. I tried five shapes and the square was largest."
	for _, text := range []string{same, same, "Ten."} {
		answers, err := json.Marshal(map[string]string{"solution": text, "text": text})
		if err != nil {
			t.Fatal(err)
		}
		if _, err := w.Pool.Exec(ctx, `INSERT INTO assessments_submission (status, submitted_at, answers_data, assessment_id, student_id) VALUES ('submitted', now(), $1::jsonb, $2, $3)`,
			string(answers), work, w.Person("student", "", 0)); err != nil {
			t.Fatal(err)
		}
	}
	read := func() []any {
		code, out := w.Call(teacher, http.MethodGet, fmt.Sprintf("/api/v1/teacher/grading/?assignment=%d", work), nil)
		if code != http.StatusOK {
			t.Fatalf("open the marking page: %d %v", code, out)
		}
		return out["submissions"].([]any)
	}
	for _, s := range read() {
		if got := s.(map[string]any)["originality"]; got != nil {
			t.Errorf("compared without being asked: %v", got)
		}
	}
	if _, err := w.Pool.Exec(ctx, `UPDATE assessments_assessment SET originality_check = true WHERE id = $1`, work); err != nil {
		t.Fatal(err)
	}
	for i, s := range read() {
		sub := s.(map[string]any)
		got, _ := sub["originality"].(map[string]any)
		matches, _ := got["matches"].([]any)
		if want := i < 2; got["compared"] != want || (len(matches) == 1) != want || matches == nil {
			t.Errorf("piece %d: %v", i, got)
		}
		if sub["status"] != "needs_review" || sub["score"] != nil {
			t.Errorf("piece %d has a mark from it: %v %v", i, sub["status"], sub["score"])
		}
	}
}
