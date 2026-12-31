package main

import (
	"testing"
	"time"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

func TestTheSamplesLearnersJoinedBeforeTheTermsWork(t *testing.T) {
	w := testkit.New(t)
	school := w.School("Joined School")
	class := w.Class(school, w.Person("teacher", "teacher", school))
	recent, old := w.Person("student", "student", school), w.Person("student", "student", school)
	w.Enrol(class, recent)
	w.Enrol(class, old)
	w.Joined(class, old, time.Now().AddDate(0, 0, -140))

	// Kept inside a transaction that is never saved, so other tests' classes stay as they are.
	tx, err := w.Pool.Begin(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = tx.Rollback(t.Context()) }()
	for range 2 { // seeding again moves nothing twice
		if err := joinedBeforeTheWork(t.Context(), tx); err != nil {
			t.Fatal(err)
		}
	}
	for learner, want := range map[int64]int{recent: 90, old: 140} {
		var days int
		if err := tx.QueryRow(t.Context(), `SELECT current_date - enrolled_at::date FROM classes_classenrollment WHERE enrolled_class_id = $1 AND student_id = $2`, class, learner).Scan(&days); err != nil {
			t.Fatal(err)
		}
		if days != want {
			t.Errorf("joined %d days ago, want %d", days, want)
		}
	}
}
