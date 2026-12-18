package learnerview

import (
	"context"
	"errors"
	"testing"

	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

func TestOnlyTheLearnersTeacherAndVerifiedParentMayReadTheirProgress(t *testing.T) {
	w := testkit.New(t)
	ctx := context.Background()
	school := w.School("Learner view school")
	learner := w.Person("student", "student", school)
	teacher := w.Person("teacher", "subject_teacher", school)
	otherTeacher := w.Person("teacher", "subject_teacher", school)
	parent := w.Person("parent", "", 0)
	pendingParent := w.Person("parent", "", 0)
	stranger := w.Person("student", "student", school)
	w.Enrol(w.Class(school, teacher), learner)
	w.Class(school, otherTeacher)
	w.LinkParent(parent, learner, "approved")
	w.LinkParent(pendingParent, learner, "pending")
	t.Cleanup(func() {
		_, _ = w.Pool.Exec(ctx, `DELETE FROM academic_access_audit_logs WHERE target_learner = $1`, learner)
	})

	as := func(id int64, role string) identity.User { return identity.User{ID: id, Role: role} }
	for _, c := range []struct {
		name   string
		viewer identity.User
		ok     bool
	}{
		{"their class teacher", as(teacher, "teacher"), true},
		{"a teacher who doesn't teach them", as(otherTeacher, "teacher"), false},
		{"their verified parent", as(parent, "parent"), true},
		{"a parent whose link is pending", as(pendingParent, "parent"), false},
		{"another learner", as(stranger, "student"), false},
	} {
		got, err := Learner(ctx, w.Pool, c.viewer, learner, "/api/v1/learners/x/progress/")
		if c.ok && (err != nil || got.ID != learner || got.Role != "student" || got.FullName == "") {
			t.Errorf("%s: got %+v, %v", c.name, got, err)
		}
		if !c.ok && !errors.Is(err, ErrNotYours) {
			t.Errorf("%s may read the learner's progress: %v", c.name, err)
		}
	}

	// The class teacher reads the learner in the class they teach; their parent in every class.
	other := w.Class(school, otherTeacher)
	w.Enrol(other, learner)
	v, err := ViewOf(ctx, w.Pool, as(teacher, "teacher"), learner, "/x/")
	if err != nil || v.TaughtBy != teacher || len(v.Classes) != 1 || v.Teaches(other) || !v.Teaches(v.Classes[0]) {
		t.Errorf("teacher's view = %+v, %v", v, err)
	}
	if v, err := ViewOf(ctx, w.Pool, as(parent, "parent"), learner, "/x/"); err != nil || v.TaughtBy != 0 || !v.Teaches(other) {
		t.Errorf("parent's view = %+v, %v", v, err)
	}

	var allowed, denied int
	if err := w.Pool.QueryRow(ctx, `SELECT count(*) FILTER (WHERE outcome = 'allowed'), count(*) FILTER (WHERE outcome = 'denied')
		FROM academic_access_audit_logs WHERE target_learner = $1 AND action = 'view_learner_progress'`, learner).Scan(&allowed, &denied); err != nil {
		t.Fatal(err)
	}
	if allowed != 4 || denied != 3 {
		t.Errorf("audit log: %d allowed, %d denied; want 4 and 3", allowed, denied)
	}
}
