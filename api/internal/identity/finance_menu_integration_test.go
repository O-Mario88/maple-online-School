package identity_test

import (
	"context"
	"testing"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

// The app shows Finance and Accounting from this answer, so it must say what the finance endpoints would (F-010).
func TestMembershipsSayWhoSeesTheSchoolsMoney(t *testing.T) {
	w := testkit.New(t)
	school := w.School("Finance menu")
	// Runs before testkit's own cleanup, which removes the people and schools fin_staff points at.
	t.Cleanup(func() {
		if _, err := w.Pool.Exec(context.Background(), `DELETE FROM fin_staff WHERE school_id = $1`, school); err != nil {
			t.Errorf("cleanup fin_staff: %v", err)
		}
	})
	for _, c := range []struct {
		name, role, profile string
		want                bool
	}{
		{"the head teacher", "headteacher", "", true},
		{"a registrar", "registrar", "", false},
		{"the bursar", "registrar", "bursar", true},
		{"the director", "registrar", "director", true},
		{"a clerk, whose position grants nothing yet", "registrar", "accounts_clerk", false},
		{"a deputy", "deputy", "", false},
		{"the director of studies", "dos", "", false},
		{"an examinations officer", "exam_officer", "", false},
	} {
		t.Run(c.name, func(t *testing.T) {
			person := w.Person("institution", c.role, school)
			if c.profile != "" {
				if _, err := w.Pool.Exec(context.Background(), `INSERT INTO fin_staff (school_id, user_id, profile) VALUES ($1, $2, $3)`, school, person, c.profile); err != nil {
					t.Fatalf("finance position: %v", err)
				}
			}
			ms, err := w.Ids.Memberships(context.Background(), person)
			if err != nil || len(ms) != 1 {
				t.Fatalf("memberships: %+v %v", ms, err)
			}
			if ms[0].SeesFinances != c.want {
				t.Errorf("sees the school's money: got %v, want %v", ms[0].SeesFinances, c.want)
			}
		})
	}
}
