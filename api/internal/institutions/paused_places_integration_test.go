package institutions

import (
	"context"
	"fmt"
	"net/http"
	"testing"
)

// Audit finding F-019: a learner in a school's class is a member of that school, whatever happens to the membership.
func TestASuspendedLearnersClassPlacesWaitForThem(t *testing.T) {
	w := newWorld(t)
	school, other := w.School("Places School"), w.School("Other School")
	head := w.Person("teacher", "headteacher", school)
	learner := w.Person("student", "student", school)
	classmate := w.Person("student", "student", school)
	ctx := context.Background()
	exec := func(sql string, args ...any) {
		t.Helper()
		if _, err := w.Pool.Exec(ctx, sql, args...); err != nil {
			t.Fatal(err)
		}
	}
	exec(`INSERT INTO institutions_institutionmembership (role, status, joined_at, institution_id, user_id) VALUES ('student', 'active', now(), $1, $2)`, other, learner)
	class, left, elsewhere := w.Class(school, head), w.Class(school, head), w.Class(other, head)
	w.Enrol(class, learner)
	w.Enrol(class, classmate)
	w.Enrol(elsewhere, learner)
	w.Enrol(left, learner)
	exec(`UPDATE classes_classenrollment SET status = 'suspended' WHERE enrolled_class_id = $1 AND student_id = $2`, left, learner)

	var membership int64
	if err := w.Pool.QueryRow(ctx, `SELECT id FROM institutions_institutionmembership WHERE user_id = $1 AND institution_id = $2`, learner, school).Scan(&membership); err != nil {
		t.Fatal(err)
	}
	set := func(status string) {
		t.Helper()
		if code, out := w.Call(head, http.MethodPatch, fmt.Sprintf("%s%d/", membershipsURL, membership), map[string]any{"status": status}); code != http.StatusOK {
			t.Fatalf("set %s: %d %v", status, code, out)
		}
	}
	want := func(when string, class, who int64, status string) {
		t.Helper()
		var got string
		if err := w.Pool.QueryRow(ctx, `SELECT status FROM classes_classenrollment WHERE enrolled_class_id = $1 AND student_id = $2`, class, who).Scan(&got); err != nil {
			t.Fatal(err)
		}
		if got != status {
			t.Errorf("%s: the place is %q, want %q", when, got, status)
		}
	}

	set("suspended")
	want("suspended", class, learner, "paused")
	want("suspended, a classmate", class, classmate, "active")
	want("suspended, at another school", elsewhere, learner, "active")

	set("active")
	want("back", class, learner, "active")
	want("back, a class they had left", left, learner, "suspended")
}
