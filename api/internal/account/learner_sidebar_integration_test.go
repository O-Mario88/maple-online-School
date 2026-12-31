package account

import (
	"context"
	"fmt"
	"net/http"
	"testing"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

const (
	learnerSidebar    = "/api/v1/navigation/sidebar/learner/"
	learnerWorkspaces = "/api/v1/learner/workspaces/"
)

func learnerSidebarAt(school int64) string {
	return fmt.Sprintf("%s?institution_id=%d", learnerSidebar, school)
}

// schoolLearner makes a learner enrolled in a class at a, with only a learner place (no class yet) at b.
func schoolLearner(t *testing.T, w *testkit.World) (learner, a, b int64) {
	t.Helper()
	a = w.School("Kampala Hill")
	b = w.School("Lakeview")
	teacher := w.Person("teacher", "subject_teacher", a)
	learner = w.Person("student", "", 0)
	w.Enrol(w.Class(a, teacher), learner)
	if _, err := w.Pool.Exec(context.Background(), `INSERT INTO institutions_institutionmembership (role, status, joined_at, institution_id, user_id)
		VALUES ('student', 'active', now(), $1, $2)`, b, learner); err != nil {
		t.Fatal(err)
	}
	return learner, a, b
}

func schoolIDs(body map[string]any) map[int64]string {
	out := map[int64]string{}
	list, _ := body["schools"].([]any)
	for _, raw := range list {
		s, _ := raw.(map[string]any)
		out[int64(s["id"].(float64))] = s["name"].(string)
	}
	return out
}

func TestLearnerWorkspacesListIndependentLearningAndTheirSchoolsOnly(t *testing.T) {
	w := accountWorld(t)
	ctx := context.Background()
	learner, a, b := schoolLearner(t, w)

	if code, _ := w.Call(0, http.MethodGet, learnerWorkspaces, nil); code != http.StatusUnauthorized {
		t.Fatalf("signed out = %d, want 401", code)
	}
	for _, who := range []int64{w.Person("teacher", "subject_teacher", a), w.Person("parent", "", 0)} {
		if code, _ := w.Call(who, http.MethodGet, learnerWorkspaces, nil); code != http.StatusForbidden {
			t.Fatalf("user %d = %d, want 403", who, code)
		}
	}

	// A school membership never takes independent learning away.
	code, body := w.Call(learner, http.MethodGet, learnerWorkspaces, nil)
	if code != http.StatusOK || body["independent"] != true {
		t.Fatalf("workspaces = %d %v", code, body)
	}
	if got := schoolIDs(body); len(got) != 2 || got[a] == "" || got[b] == "" {
		t.Fatalf("schools = %v, want %d and %d", got, a, b)
	}

	// An independent learner has no school at all.
	solo := w.Person("student", "", 0)
	code, body = w.Call(solo, http.MethodGet, learnerWorkspaces, nil)
	if code != http.StatusOK || body["independent"] != true || len(schoolIDs(body)) != 0 {
		t.Fatalf("independent learner = %d %v", code, body)
	}

	// A dropped enrolment and a closed school both drop out of the list.
	if _, err := w.Pool.Exec(ctx, `UPDATE classes_classenrollment SET status = 'dropped' WHERE student_id = $1`, learner); err != nil {
		t.Fatal(err)
	}
	if _, err := w.Pool.Exec(ctx, `UPDATE institutions_institution SET is_active = false WHERE id = $1`, b); err != nil {
		t.Fatal(err)
	}
	if code, body = w.Call(learner, http.MethodGet, learnerWorkspaces, nil); code != http.StatusOK || len(schoolIDs(body)) != 0 {
		t.Fatalf("after leaving = %d %v, want no schools", code, body)
	}
}

// The switcher offers school work and own study to a learner who has both, and names the class at each school.
func TestLearnerWorkspacesSayWhetherTheyStudyOnTheirOwnAndTheirClass(t *testing.T) {
	w := accountWorld(t)
	ctx := context.Background()
	learner, a, _ := schoolLearner(t, w)
	read := func() (bool, map[int64]string) {
		code, body := w.Call(learner, http.MethodGet, learnerWorkspaces, nil)
		if code != http.StatusOK {
			t.Fatalf("workspaces = %d %v", code, body)
		}
		levels := map[int64]string{}
		for _, raw := range body["schools"].([]any) {
			s := raw.(map[string]any)
			levels[int64(s["id"].(float64))] = s["level"].(string)
		}
		return body["own_study"].(bool), levels
	}
	var level int64
	var name string
	if err := w.Pool.QueryRow(ctx, `SELECT l.id, l.name FROM classes_classenrollment e JOIN classes_class c ON c.id = e.enrolled_class_id
		JOIN curriculum_classlevel l ON l.id = c.class_level_id WHERE e.student_id = $1 AND c.institution_id = $2 AND e.status = 'active' LIMIT 1`, learner, a).Scan(&level, &name); err != nil {
		t.Fatal(err)
	}
	own, levels := read()
	if own || levels[a] != name {
		t.Fatalf("before any set-up: own study %v, class %q, want false and %q", own, levels[a], name)
	}
	if _, err := w.Pool.Exec(ctx, `INSERT INTO account_setups (account_id, track_id, class_level_id)
		SELECT $1, e.track_id, c.id FROM curriculum_classlevel c JOIN curriculum_educationlevel e ON e.id = c.level_id WHERE c.id = $2`, learner, level); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		_, _ = w.Pool.Exec(context.Background(), `DELETE FROM account_setups WHERE account_id = $1`, learner)
	})
	if own, _ = read(); !own {
		t.Error("a learner with a set-up of their own has own study")
	}
}

func TestLearnerSidebarAnswersForTheChosenContextOnly(t *testing.T) {
	w := accountWorld(t)
	learner, a, b := schoolLearner(t, w)
	elsewhere := w.School("Elsewhere")

	if code, _ := w.Call(0, http.MethodGet, learnerSidebar, nil); code != http.StatusUnauthorized {
		t.Fatalf("signed out = %d, want 401", code)
	}
	for _, path := range []string{learnerSidebar + "?institution_id=abc", learnerSidebar + "?institution_id=0", learnerSidebar + "?institution_id=-3"} {
		if code, body := w.Call(learner, http.MethodGet, path, nil); code != http.StatusBadRequest {
			t.Fatalf("GET %s = %d %v, want 400", path, code, body)
		}
	}

	// Without a school, the menu is the learner's independent learning.
	code, body := w.Call(learner, http.MethodGet, learnerSidebar, nil)
	ctxBody, _ := body["learner_context"].(map[string]any)
	if code != http.StatusOK || body["scope"] != "learner" || body["revision"] != float64(0) || ctxBody["kind"] != "independent" || ctxBody["school_id"] != nil {
		t.Fatalf("independent = %d %v", code, body)
	}

	for school, name := range map[int64]string{a: "Kampala Hill", b: "Lakeview"} {
		code, body := w.Call(learner, http.MethodGet, learnerSidebarAt(school), nil)
		ctxBody, _ := body["learner_context"].(map[string]any)
		if code != http.StatusOK || ctxBody["kind"] != "school" || int64(ctxBody["school_id"].(float64)) != school {
			t.Fatalf("school %d = %d %v", school, code, body)
		}
		if got, _ := ctxBody["school_name"].(string); len(got) < len(name) || got[:len(name)] != name {
			t.Fatalf("school %d name = %q, want %s…", school, got, name)
		}
	}

	// A school they don't learn at and one that doesn't exist look the same; other roles are refused.
	for _, school := range []int64{elsewhere, 999_999_999} {
		if code, _ := w.Call(learner, http.MethodGet, learnerSidebarAt(school), nil); code != http.StatusForbidden {
			t.Fatalf("school %d = %d, want 403", school, code)
		}
	}
	teacher := w.Person("teacher", "subject_teacher", a)
	if code, _ := w.Call(teacher, http.MethodGet, learnerSidebar, nil); code != http.StatusForbidden {
		t.Fatalf("teacher = %d, want 403", code)
	}
	if code, _ := w.CallWithHeaders(teacher, http.MethodPut, learnerSidebar, map[string]any{"collapsed": true, "expanded_groups": []string{}}, ifMatch(0)); code != http.StatusForbidden {
		t.Fatalf("teacher PUT = %d, want 403", code)
	}
}

func TestLearnerSidebarSavesEachContextWithARevision(t *testing.T) {
	w := accountWorld(t)
	ctx := context.Background()
	learner, a, _ := schoolLearner(t, w)
	open := map[string]any{"collapsed": false, "expanded_groups": []string{"more"}}

	if code, body := w.Call(learner, http.MethodPut, learnerSidebarAt(a), open); code != http.StatusBadRequest {
		t.Fatalf("PUT without If-Match = %d %v, want 400", code, body)
	}
	code, body := w.CallWithHeaders(learner, http.MethodPut, learnerSidebarAt(a), open, ifMatch(0))
	if code != http.StatusOK || body["revision"] != float64(1) {
		t.Fatalf("first school save = %d %v", code, body)
	}
	if groups, _ := body["expanded_groups"].([]any); len(groups) != 1 || groups[0] != "more" {
		t.Fatalf("saved groups = %v", body["expanded_groups"])
	}
	if code, body := w.CallWithHeaders(learner, http.MethodPut, learnerSidebarAt(a), map[string]any{"collapsed": true, "expanded_groups": []string{}}, ifMatch(0)); code != http.StatusPreconditionFailed {
		t.Fatalf("stale save = %d %v, want 412", code, body)
	}

	// The independent context keeps its own state, saved separately.
	if code, body := w.Call(learner, http.MethodGet, learnerSidebar, nil); code != http.StatusOK || body["revision"] != float64(0) {
		t.Fatalf("independent before save = %d %v", code, body)
	}
	code, body = w.CallWithHeaders(learner, http.MethodPut, learnerSidebar, map[string]any{"collapsed": true, "expanded_groups": []string{}}, ifMatch(0))
	if code != http.StatusOK || body["revision"] != float64(1) || body["collapsed"] != true {
		t.Fatalf("independent save = %d %v", code, body)
	}
	if code, body := w.CallWithHeaders(learner, http.MethodPut, learnerSidebar, open, ifMatch(0)); code != http.StatusPreconditionFailed {
		t.Fatalf("stale independent save = %d %v, want 412", code, body)
	}
	if code, body := w.Call(learner, http.MethodGet, learnerSidebarAt(a), nil); code != http.StatusOK || body["revision"] != float64(1) || body["collapsed"] != false {
		t.Fatalf("school after independent save = %d %v", code, body)
	}

	// Only the menu's own state is writable.
	for _, bad := range []map[string]any{
		{"collapsed": true, "expanded_groups": []string{"finance"}},
		{"collapsed": true, "expanded_groups": []string{}, "user_id": 1},
		{"collapsed": true, "expanded_groups": []string{}, "learner_context": map[string]any{"kind": "school"}},
		{"collapsed": true},
	} {
		if code, body := w.CallWithHeaders(learner, http.MethodPut, learnerSidebarAt(a), bad, ifMatch(1)); code != http.StatusBadRequest {
			t.Fatalf("PUT %v = %d %v, want 400", bad, code, body)
		}
	}

	// Once the learner leaves the school, its menu stops answering; the independent one carries on.
	if _, err := w.Pool.Exec(ctx, `UPDATE classes_classenrollment SET status = 'dropped' WHERE student_id = $1`, learner); err != nil {
		t.Fatal(err)
	}
	if code, _ := w.Call(learner, http.MethodGet, learnerSidebarAt(a), nil); code != http.StatusForbidden {
		t.Fatalf("left school GET = %d, want 403", code)
	}
	if code, _ := w.CallWithHeaders(learner, http.MethodPut, learnerSidebarAt(a), open, ifMatch(1)); code != http.StatusForbidden {
		t.Fatalf("left school PUT = %d, want 403", code)
	}
	if code, body := w.Call(learner, http.MethodGet, learnerSidebar, nil); code != http.StatusOK || body["revision"] != float64(1) {
		t.Fatalf("independent after leaving = %d %v", code, body)
	}
	var rows int
	if err := w.Pool.QueryRow(ctx, `SELECT count(*) FROM learner_sidebar_preferences WHERE user_id = $1`, learner).Scan(&rows); err != nil || rows != 2 {
		t.Fatalf("stored rows = %d (%v), want 2", rows, err)
	}
}
