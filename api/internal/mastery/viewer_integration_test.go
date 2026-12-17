package mastery

import (
	"context"
	"fmt"
	"net/http"
	"testing"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

// A learner's class teacher and verified parent read the learner's Skill Tree mastery and learning time (Edwin, 17 Dec
// 2026); a teacher who doesn't teach them, a parent without an approved link and another learner get nothing.
func TestTheLearnersTeacherAndParentReadTheirMasteryAndNobodyElse(t *testing.T) {
	w := testkit.New(t)
	r := chi.NewRouter()
	NewHandler(w.Pool, nil, w.Auth.RequireUser).Mount(r)
	w.Router = r

	school := w.School("Mastery viewer school")
	learner := w.Person("student", "student", school)
	teacher := w.Person("teacher", "subject_teacher", school)
	otherTeacher := w.Person("teacher", "subject_teacher", school)
	parent := w.Person("parent", "", 0)
	pendingParent := w.Person("parent", "", 0)
	other := w.Person("student", "student", school)
	w.Enrol(w.Class(school, teacher), learner)
	w.LinkParent(parent, learner, "approved")
	w.LinkParent(pendingParent, learner, "pending")
	t.Cleanup(func() {
		_, _ = w.Pool.Exec(context.Background(), `DELETE FROM academic_access_audit_logs WHERE target_learner = $1`, learner)
	})

	mastery := fmt.Sprintf("/api/v1/learners/%d/mastery/", learner)
	activity := fmt.Sprintf("/api/v1/learners/%d/activity/?tz=Africa/Kampala", learner)
	for _, viewer := range []int64{teacher, parent} {
		if code, body := w.Call(viewer, http.MethodGet, mastery, nil); code != http.StatusOK || body["learner_id"] != fmt.Sprint(learner) {
			t.Errorf("viewer %d reading the learner's mastery = %d %v", viewer, code, body)
		}
		if code, body := w.Call(viewer, http.MethodGet, activity, nil); code != http.StatusOK || body["days"] == nil {
			t.Errorf("viewer %d reading the learner's learning time = %d %v", viewer, code, body)
		}
	}
	// The teacher's mastery summary counts only their own learners: the learner's skill, never the other learner's.
	ctx := context.Background()
	mine, theirs := fmt.Sprintf("viewer-mine-%d", learner), fmt.Sprintf("viewer-theirs-%d", learner)
	for _, row := range []struct {
		learner int64
		skill   string
	}{{learner, mine}, {other, theirs}} {
		if _, err := w.Pool.Exec(ctx, `INSERT INTO learner_skill_mastery (learner_id, skill_code, subject_key, weighted_mastery_score, status)
			VALUES ($1, $2, 'mathematics', 90, 'mastered')`, row.learner, row.skill); err != nil {
			t.Fatal(err)
		}
	}
	_, summary := w.Call(teacher, http.MethodGet, "/api/v1/teacher/mastery/", nil)
	skills := map[string]bool{}
	for _, s := range summary["skills"].([]any) {
		skills[s.(map[string]any)["skill_code"].(string)] = true
	}
	if !skills[mine] || skills[theirs] {
		t.Errorf("teacher's mastery summary: has their learner's skill %v, another learner's %v", skills[mine], skills[theirs])
	}

	for _, stranger := range []int64{otherTeacher, pendingParent, other} {
		if code, _ := w.Call(stranger, http.MethodGet, mastery, nil); code != http.StatusNotFound {
			t.Errorf("user %d reading the learner's mastery = %d", stranger, code)
		}
		if code, _ := w.Call(stranger, http.MethodGet, activity, nil); code != http.StatusNotFound {
			t.Errorf("user %d reading the learner's learning time = %d", stranger, code)
		}
	}
}
