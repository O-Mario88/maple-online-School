package account

import (
	"context"
	"fmt"
	"net/http"
	"testing"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

const (
	parentSidebar    = "/api/v1/navigation/sidebar/parent/"
	parentWorkspaces = "/api/v1/parent/workspaces/"
)

// parentFamily makes a parent with two approved children: one learning at a school, one learning on their own.
func parentFamily(t *testing.T, w *testkit.World) (parent, atSchool, solo, school int64) {
	t.Helper()
	school = w.School("Kampala Hill")
	teacher := w.Person("teacher", "subject_teacher", school)
	parent = w.Person("parent", "", 0)
	atSchool = w.Person("student", "", 0)
	solo = w.Person("student", "", 0)
	w.Enrol(w.Class(school, teacher), atSchool)
	w.LinkParent(parent, atSchool, "approved")
	w.LinkParent(parent, solo, "approved")
	return parent, atSchool, solo, school
}

func childKey(learner int64) string { return fmt.Sprintf("student-%d", learner) }

// childrenByKey reads the workspaces' children as key → their schools' ids.
func childrenByKey(body map[string]any) map[string][]int64 {
	out := map[string][]int64{}
	list, _ := body["children"].([]any)
	for _, raw := range list {
		c, _ := raw.(map[string]any)
		ids := []int64{}
		schools, _ := c["schools"].([]any)
		for _, s := range schools {
			ids = append(ids, int64(s.(map[string]any)["id"].(float64)))
		}
		out[c["key"].(string)] = ids
	}
	return out
}

func TestParentWorkspacesListTheirChildrenAndEachChildsSchools(t *testing.T) {
	w := accountWorld(t)
	parent, atSchool, solo, school := parentFamily(t, w)

	if code, _ := w.Call(0, http.MethodGet, parentWorkspaces, nil); code != http.StatusUnauthorized {
		t.Fatalf("signed out = %d, want 401", code)
	}
	for _, who := range []int64{w.Person("teacher", "subject_teacher", school), atSchool} {
		if code, _ := w.Call(who, http.MethodGet, parentWorkspaces, nil); code != http.StatusForbidden {
			t.Fatalf("user %d = %d, want 403", who, code)
		}
	}

	code, body := w.Call(parent, http.MethodGet, parentWorkspaces, nil)
	got := childrenByKey(body)
	if code != http.StatusOK || len(got) != 2 {
		t.Fatalf("workspaces = %d %v", code, body)
	}
	if s := got[childKey(atSchool)]; len(s) != 1 || s[0] != school {
		t.Fatalf("school child's schools = %v, want [%d]", s, school)
	}
	if s, ok := got[childKey(solo)]; !ok || len(s) != 0 {
		t.Fatalf("independent child's schools = %v (listed %v), want none", s, ok)
	}

	// A link still waiting for consent is not a child of theirs yet, and a parent with none gets an empty list.
	pending := w.Person("student", "", 0)
	w.LinkParent(parent, pending, "pending")
	if _, body = w.Call(parent, http.MethodGet, parentWorkspaces, nil); len(childrenByKey(body)) != 2 {
		t.Fatalf("with a pending link = %v, want the two approved children", body)
	}
	alone := w.Person("parent", "", 0)
	if code, body = w.Call(alone, http.MethodGet, parentWorkspaces, nil); code != http.StatusOK || len(childrenByKey(body)) != 0 {
		t.Fatalf("parent without children = %d %v", code, body)
	}
}

func TestParentSidebarKeepsTheChosenChildOnlyWhileTheyAreTheirs(t *testing.T) {
	w := accountWorld(t)
	ctx := context.Background()
	parent, atSchool, solo, school := parentFamily(t, w)
	stranger := w.Person("student", "", 0)

	if code, _ := w.Call(0, http.MethodGet, parentSidebar, nil); code != http.StatusUnauthorized {
		t.Fatalf("signed out = %d, want 401", code)
	}
	for _, method := range []string{http.MethodGet, http.MethodPut} {
		if code, _ := w.CallWithHeaders(atSchool, method, parentSidebar, map[string]any{"collapsed": false, "expanded_groups": []string{}}, map[string]string{"If-Match": `"0"`}); code != http.StatusForbidden {
			t.Fatalf("%s by a learner = %d, want 403", method, code)
		}
	}

	// Nothing saved: the first child is chosen.
	code, body := w.Call(parent, http.MethodGet, parentSidebar, nil)
	pc, _ := body["parent_context"].(map[string]any)
	if code != http.StatusOK || body["scope"] != "parent" || body["revision"] != float64(0) || pc["child"] != childKey(atSchool) {
		t.Fatalf("first read = %d %v", code, body)
	}
	// A child at a school makes it the school parent's menu (they pay the school).
	if pc["kind"] != "school" {
		t.Fatalf("kind for a school child = %v, want school", pc["kind"])
	}
	if schools, _ := pc["schools"].([]any); len(schools) != 1 || int64(schools[0].(map[string]any)["id"].(float64)) != school {
		t.Fatalf("chosen child's schools = %v", pc["schools"])
	}

	save := func(child string, revision string) (int, map[string]any) {
		return w.CallWithHeaders(parent, http.MethodPut, parentSidebar,
			map[string]any{"collapsed": true, "expanded_groups": []string{}, "child": child}, map[string]string{"If-Match": revision})
	}
	if code, _ := w.Call(parent, http.MethodPut, parentSidebar, map[string]any{"collapsed": true, "expanded_groups": []string{}, "child": childKey(solo)}); code != http.StatusBadRequest {
		t.Fatalf("save without If-Match = %d, want 400", code)
	}
	for _, bad := range []map[string]any{
		{"collapsed": true, "expanded_groups": []string{"more"}, "child": childKey(solo)},
		{"collapsed": true, "expanded_groups": []string{}},
		{"collapsed": true, "expanded_groups": []string{}, "child": childKey(solo), "theme": "dark"},
	} {
		if code, body := w.CallWithHeaders(parent, http.MethodPut, parentSidebar, bad, map[string]string{"If-Match": `"0"`}); code != http.StatusBadRequest {
			t.Fatalf("bad body %v = %d %v, want 400", bad, code, body)
		}
	}
	for _, other := range []string{childKey(stranger), "daniel", "student-0"} {
		if code, _ := save(other, `"0"`); code != http.StatusForbidden {
			t.Fatalf("choosing %s = %d, want 403", other, code)
		}
	}

	code, body = save(childKey(solo), `"0"`)
	pc, _ = body["parent_context"].(map[string]any)
	if code != http.StatusOK || body["revision"] != float64(1) || body["collapsed"] != true || pc["child"] != childKey(solo) {
		t.Fatalf("save = %d %v", code, body)
	}
	if schools, _ := pc["schools"].([]any); len(schools) != 0 {
		t.Fatalf("independent child's schools = %v, want none", schools)
	}
	// A child learning on their own makes it the independent parent's menu (they pay Maple).
	if pc["kind"] != "independent" {
		t.Fatalf("kind for an independent child = %v, want independent", pc["kind"])
	}
	if code, _ := save(childKey(atSchool), `"0"`); code != http.StatusPreconditionFailed {
		t.Fatalf("stale save = %d, want 412", code)
	}
	if _, body = w.Call(parent, http.MethodGet, parentSidebar, nil); body["parent_context"].(map[string]any)["child"] != childKey(solo) {
		t.Fatalf("read after save = %v", body)
	}

	// Once the link is withdrawn, the saved child no longer answers: the menu falls back to the child still theirs.
	if _, err := w.Pool.Exec(ctx, `UPDATE parent_portal_parentstudentlink l SET consent_status = 'revoked'
		FROM accounts_studentprofile sp WHERE sp.id = l.student_profile_id AND sp.user_id = $1`, solo); err != nil {
		t.Fatal(err)
	}
	if _, body = w.Call(parent, http.MethodGet, parentSidebar, nil); body["parent_context"].(map[string]any)["child"] != childKey(atSchool) {
		t.Fatalf("after unlinking = %v, want %s", body, childKey(atSchool))
	}
	if code, _ := save(childKey(solo), `"1"`); code != http.StatusForbidden {
		t.Fatalf("choosing an unlinked child = %d, want 403", code)
	}

	// A parent with no children has no context, and saves only their own menu state.
	alone := w.Person("parent", "", 0)
	code, body = w.Call(alone, http.MethodGet, parentSidebar, nil)
	if code != http.StatusOK || body["parent_context"] != nil {
		t.Fatalf("no children = %d %v", code, body)
	}
	if code, body := w.CallWithHeaders(alone, http.MethodPut, parentSidebar, map[string]any{"collapsed": true, "expanded_groups": []string{}}, map[string]string{"If-Match": `"0"`}); code != http.StatusOK || body["revision"] != float64(1) {
		t.Fatalf("save with no children = %d %v", code, body)
	}
}

// The parent menu's counts are the parent's unread messages and the chosen child's open homework this term: real
// counts from the records the Messages and Academics pages read, never the design's sample figures.
func TestParentSidebarCountsFollowTheChosenChild(t *testing.T) {
	w := accountWorld(t)
	ctx := context.Background()
	parent, atSchool, solo, school := parentFamily(t, w)
	other := w.Person("parent", "", 0)

	for _, row := range []struct {
		parent int64
		key    string
		unread int
	}{{parent, "teacher-1", 2}, {parent, "teacher-2", 3}, {other, "teacher-1", 7}} {
		if _, err := w.Pool.Exec(ctx, `INSERT INTO parent_message_threads (parent_user_id, thread_key, kind, name, unread_count)
			VALUES ($1, $2, 'teacher', 'Teacher', $3)`, row.parent, row.key, row.unread); err != nil {
			t.Fatal(err)
		}
	}
	// The first child's academics are the sample family's stored rows; the other's are their own records.
	if _, err := w.Pool.Exec(ctx, `UPDATE scheduling_academicterm SET name = 'Term 2 2026' WHERE id = $1`, w.Term(school)); err != nil {
		t.Fatal(err)
	}
	if _, err := w.Pool.Exec(ctx, `UPDATE accounts_studentprofile SET default_institution_id = $1 WHERE user_id = $2`, school, atSchool); err != nil {
		t.Fatal(err)
	}
	for _, hw := range []struct{ term, title string }{
		{"Term 2, 2026", "Fractions worksheet"}, {"Term 2, 2026", "Essay"}, {"Term 1, 2026", "Last term's map"},
	} {
		if _, err := w.Pool.Exec(ctx, `INSERT INTO parent_child_homework (parent_user_id, child_key, term_label, title, subject, due_label, date_label)
			VALUES ($1, $2, $3, $4, 'Maths', 'Fri', '20 Dec')`, parent, childKey(atSchool), hw.term, hw.title); err != nil {
			t.Fatal(err)
		}
	}
	tutor := w.Person("teacher", "", 0)
	class := w.Class(school, tutor)
	w.Enrol(class, solo)
	for title, dueInHours := range map[string]int{"Reading log": 24, "Missed worksheet": -1} {
		if _, err := w.Pool.Exec(ctx, `WITH work AS (
			INSERT INTO assessments_assessment (type, source, max_score, created_at, created_by_id, instructions, is_published, title, due_at, builder_config)
			VALUES ('assignment', 'manual_school_test', 20, now(), $1, '', true, $2, now() + make_interval(hours => $3), '{}') RETURNING id)
			INSERT INTO assessment_classes (assessment_id, class_id) SELECT id, $4 FROM work`, tutor, title, dueInHours, class); err != nil {
			t.Fatal(err)
		}
	}

	badges := func(body map[string]any) map[string]any { b, _ := body["badges"].(map[string]any); return b }
	_, body := w.Call(parent, http.MethodGet, parentSidebar, nil)
	if b := badges(body); b["messages"] != float64(5) || b["assignments"] != float64(2) {
		t.Fatalf("first child's counts = %v, want messages 5 and assignments 2", b)
	}
	_, body = w.CallWithHeaders(parent, http.MethodPut, parentSidebar,
		map[string]any{"collapsed": false, "expanded_groups": []string{}, "child": childKey(solo)}, map[string]string{"If-Match": `"0"`})
	if b := badges(body); b["messages"] != float64(5) || b["assignments"] != float64(1) {
		t.Fatalf("after choosing the other child = %v, want messages 5 and assignments 1", b)
	}
	if _, body = w.Call(w.Person("parent", "", 0), http.MethodGet, parentSidebar, nil); badges(body)["assignments"] != nil || badges(body)["messages"] != float64(0) {
		t.Fatalf("no children = %v, want messages 0 and no assignments count", badges(body))
	}
}
