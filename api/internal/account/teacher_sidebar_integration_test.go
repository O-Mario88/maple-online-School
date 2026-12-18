package account

import (
	"context"
	"fmt"
	"net/http"
	"slices"
	"testing"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

const teacherSidebar = "/api/v1/navigation/sidebar/institution_teacher/"

func teacherSidebarAt(school int64) string {
	return fmt.Sprintf("%s?institution_id=%d", teacherSidebar, school)
}

func ifMatch(revision int64) map[string]string {
	return map[string]string{"If-Match": fmt.Sprintf(`"%d"`, revision)}
}

// twoSchoolTeacher makes an independent teacher who is a subject teacher at a and a class teacher at b, where both
// schools run a class with the same name.
func twoSchoolTeacher(t *testing.T, w *testkit.World) (teacher, a, b int64) {
	t.Helper()
	ctx := context.Background()
	a = w.School("Lakeview")
	b = w.School("Kampala Hill")
	teacher = w.Person("teacher", "subject_teacher", a)
	if _, err := w.Pool.Exec(ctx, `INSERT INTO institutions_institutionmembership (role, status, joined_at, institution_id, user_id)
		VALUES ('class_teacher', 'active', now(), $1, $2)`, b, teacher); err != nil {
		t.Fatal(err)
	}
	for _, school := range []int64{a, b} {
		if _, err := w.Pool.Exec(ctx, `UPDATE classes_class SET title = 'O-Level Mathematics' WHERE id = $1`, w.Class(school, teacher)); err != nil {
			t.Fatal(err)
		}
	}
	return teacher, a, b
}

func TestTeacherSidebarNeedsAnActiveTeachingPlaceAtTheChosenSchool(t *testing.T) {
	w := accountWorld(t)
	ctx := context.Background()
	teacher, a, b := twoSchoolTeacher(t, w)

	elsewhere := w.School("Elsewhere")
	closed := w.School("Closed")
	if _, err := w.Pool.Exec(ctx, `INSERT INTO institutions_institutionmembership (role, status, joined_at, institution_id, user_id)
		VALUES ('subject_teacher', 'active', now(), $1, $2)`, closed, teacher); err != nil {
		t.Fatal(err)
	}
	if _, err := w.Pool.Exec(ctx, `UPDATE institutions_institution SET is_active = false WHERE id = $1`, closed); err != nil {
		t.Fatal(err)
	}

	for _, path := range []string{teacherSidebar, teacherSidebar + "?institution_id=abc", teacherSidebar + "?institution_id=0", teacherSidebar + "?institution_id=-2"} {
		if code, body := w.Call(teacher, http.MethodGet, path, nil); code != http.StatusBadRequest {
			t.Fatalf("GET %s = %d %v, want 400", path, code, body)
		}
	}
	if code, _ := w.Call(0, http.MethodGet, teacherSidebarAt(a), nil); code != http.StatusUnauthorized {
		t.Fatalf("signed out = %d, want 401", code)
	}

	// Each school answers for itself, with the teacher's roles there; nothing is chosen by membership order.
	for school, role := range map[int64]string{a: "subject_teacher", b: "class_teacher"} {
		code, body := w.Call(teacher, http.MethodGet, teacherSidebarAt(school), nil)
		if code != http.StatusOK {
			t.Fatalf("GET school %d = %d %v", school, code, body)
		}
		ctxBody, _ := body["school_context"].(map[string]any)
		if ctxBody == nil || int64(ctxBody["school_id"].(float64)) != school || ctxBody["role"] != role {
			t.Fatalf("school %d context = %v, want role %s", school, ctxBody, role)
		}
		if body["scope"] != "institution_teacher" || body["revision"] != float64(0) || body["collapsed"] != false {
			t.Fatalf("school %d first read = %v", school, body)
		}
		caps, _ := body["capabilities"].([]any)
		if !slices.Contains(caps, any("assignments.grade")) || !slices.Contains(caps, any("attendance.record")) {
			t.Fatalf("school %d capabilities = %v", school, caps)
		}
	}

	// A school they don't work at, an inactive one, and one that doesn't exist all look the same: denied.
	for _, school := range []int64{elsewhere, closed, 999_999_999} {
		if code, body := w.Call(teacher, http.MethodGet, teacherSidebarAt(school), nil); code != http.StatusForbidden {
			t.Fatalf("GET school %d = %d %v, want 403", school, code, body)
		}
	}

	// The registrar works at the school but doesn't teach; a learner is no staff at all.
	registrar := w.Person("institution", "registrar", a)
	learner := w.Person("student", "student", a)
	for _, who := range []int64{registrar, learner} {
		if code, body := w.Call(who, http.MethodGet, teacherSidebarAt(a), nil); code != http.StatusForbidden {
			t.Fatalf("user %d GET = %d %v, want 403", who, code, body)
		}
		if code, _ := w.CallWithHeaders(who, http.MethodPut, teacherSidebarAt(a), map[string]any{"collapsed": true, "expanded_groups": []string{}}, ifMatch(0)); code != http.StatusForbidden {
			t.Fatalf("user %d PUT = %d, want 403", who, code)
		}
	}

	// A counsellor has a teaching place but only the capabilities that role carries.
	counsellor := w.Person("teacher", "counselor", a)
	code, body := w.Call(counsellor, http.MethodGet, teacherSidebarAt(a), nil)
	if code != http.StatusOK {
		t.Fatalf("counsellor GET = %d %v", code, body)
	}
	caps, _ := body["capabilities"].([]any)
	if !slices.Contains(caps, any("learners.read")) || slices.Contains(caps, any("assignments.grade")) || slices.Contains(caps, any("attendance.record")) {
		t.Fatalf("counsellor capabilities = %v", caps)
	}
}

func TestTeacherSidebarSavesPerSchoolWithARevision(t *testing.T) {
	w := accountWorld(t)
	ctx := context.Background()
	teacher, a, b := twoSchoolTeacher(t, w)
	open := map[string]any{"collapsed": true, "expanded_groups": []string{"more"}}

	if code, body := w.Call(teacher, http.MethodPut, teacherSidebarAt(a), open); code != http.StatusBadRequest {
		t.Fatalf("PUT without If-Match = %d %v, want 400", code, body)
	}
	code, body := w.CallWithHeaders(teacher, http.MethodPut, teacherSidebarAt(a), open, ifMatch(0))
	if code != http.StatusOK || body["revision"] != float64(1) || body["collapsed"] != true {
		t.Fatalf("first save = %d %v", code, body)
	}
	if groups, _ := body["expanded_groups"].([]any); len(groups) != 1 || groups[0] != "more" {
		t.Fatalf("saved groups = %v", body["expanded_groups"])
	}

	// A second device that still holds revision 0 must not overwrite the save it never saw.
	if code, body := w.CallWithHeaders(teacher, http.MethodPut, teacherSidebarAt(a), map[string]any{"collapsed": false, "expanded_groups": []string{}}, ifMatch(0)); code != http.StatusPreconditionFailed {
		t.Fatalf("stale save = %d %v, want 412", code, body)
	}
	code, body = w.CallWithHeaders(teacher, http.MethodPut, teacherSidebarAt(a), map[string]any{"collapsed": false, "expanded_groups": []string{"more"}}, ifMatch(1))
	if code != http.StatusOK || body["revision"] != float64(2) || body["collapsed"] != false {
		t.Fatalf("second save = %d %v", code, body)
	}

	// The other school keeps its own, untouched preferences.
	if code, body := w.Call(teacher, http.MethodGet, teacherSidebarAt(b), nil); code != http.StatusOK || body["revision"] != float64(0) || body["collapsed"] != false {
		t.Fatalf("other school = %d %v", code, body)
	}

	// Only collapsed and expanded_groups are writable, and only the menu's own groups.
	for _, bad := range []map[string]any{
		{"collapsed": true, "expanded_groups": []string{"finance"}},
		{"collapsed": true, "expanded_groups": []string{}, "user_id": 1},
		{"collapsed": true, "expanded_groups": []string{}, "badges": map[string]int{"ungraded": 0}},
		{"collapsed": true, "expanded_groups": []string{}, "role": "headteacher"},
		{"expanded_groups": []string{}},
	} {
		if code, body := w.CallWithHeaders(teacher, http.MethodPut, teacherSidebarAt(a), bad, ifMatch(2)); code != http.StatusBadRequest {
			t.Fatalf("PUT %v = %d %v, want 400", bad, code, body)
		}
	}

	// Once the teacher leaves the school, reads and writes stop at once; the stored row stays for review.
	if _, err := w.Pool.Exec(ctx, `UPDATE institutions_institutionmembership SET status = 'inactive' WHERE user_id = $1 AND institution_id = $2`, teacher, a); err != nil {
		t.Fatal(err)
	}
	if code, _ := w.Call(teacher, http.MethodGet, teacherSidebarAt(a), nil); code != http.StatusForbidden {
		t.Fatalf("revoked GET = %d, want 403", code)
	}
	if code, _ := w.CallWithHeaders(teacher, http.MethodPut, teacherSidebarAt(a), open, ifMatch(2)); code != http.StatusForbidden {
		t.Fatalf("revoked PUT = %d, want 403", code)
	}
	var rows int
	if err := w.Pool.QueryRow(ctx, `SELECT count(*) FROM teacher_sidebar_preferences WHERE user_id = $1`, teacher).Scan(&rows); err != nil || rows != 1 {
		t.Fatalf("stored rows = %d (%v), want 1", rows, err)
	}
}

func TestTeacherSidebarBadgeCountsOnlyThatSchoolsMarking(t *testing.T) {
	w := accountWorld(t)
	ctx := context.Background()
	teacher, a, b := twoSchoolTeacher(t, w)

	work := func(term any) int64 {
		var id int64
		if err := w.Pool.QueryRow(ctx, `INSERT INTO assessments_assessment (title, instructions, type, source, max_score, is_published, created_by_id, created_at, term_id)
			VALUES ('Quiz', '', 'assignment', 'manual_school_test', 100, true, $1, now(), $2) RETURNING id`, teacher, term).Scan(&id); err != nil {
			t.Fatal(err)
		}
		return id
	}
	hand := func(assessment int64, n int) {
		for range n {
			student := w.Person("student", "student", a)
			if _, err := w.Pool.Exec(ctx, `INSERT INTO assessments_submission (assessment_id, student_id, status, submitted_at, answers_data)
				VALUES ($1, $2, 'submitted', now(), '{}')`, assessment, student); err != nil {
				t.Fatal(err)
			}
		}
	}
	hand(work(w.Term(a)), 2)
	hand(work(w.Term(b)), 1)
	hand(work(nil), 1) // personal tutoring work belongs to no school

	for school, want := range map[int64]float64{a: 2, b: 1} {
		code, body := w.Call(teacher, http.MethodGet, teacherSidebarAt(school), nil)
		badges, _ := body["badges"].(map[string]any)
		if code != http.StatusOK || badges == nil || badges["ungraded"] != want {
			t.Fatalf("school %d badges = %d %v, want ungraded %v", school, code, body["badges"], want)
		}
	}
}
