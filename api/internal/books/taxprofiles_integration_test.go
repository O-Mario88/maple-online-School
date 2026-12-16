package books_test

import (
	"context"
	"fmt"
	"net/http"
	"testing"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

const taxProfilesPath = "/api/v1/command/tax-profiles/"

// Maple's admins see the teachers' tax profiles waiting for verification and verify them, never their own (Edwin's
// audit and WHT spec, 12 Dec 2026; phase 27d).
func TestMaplesAdminsVerifyTeachersTaxProfiles(t *testing.T) {
	w, _, _ := payWorld(t)
	admin, teacher := w.Person("admin", "", 0), w.Person("teacher", "", 0)
	t.Cleanup(func() { forgetTaxProfiles(w, teacher) })
	if _, err := w.Pool.Exec(t.Context(), `INSERT INTO teacher_tax_profiles (teacher_id, classification, tin, wht_rate_bp)
		VALUES ($1, 'RESIDENT_INDIVIDUAL', '1000000002', 600)`, teacher); err != nil {
		t.Fatal(err)
	}

	waiting := func() map[string]any {
		code, out := w.Call(admin, http.MethodGet, taxProfilesPath, nil)
		if code != http.StatusOK {
			t.Fatalf("the profiles: %d %v", code, out)
		}
		for _, x := range out["waiting"].([]any) {
			if p := x.(map[string]any); p["teacher"] == float64(teacher) {
				return p
			}
		}
		return nil
	}
	p := waiting()
	if p == nil || p["tin"] != "1000000002" || p["name"] == "" {
		t.Fatalf("the teacher's profile waits with their name and TIN: %v", p)
	}

	verify := fmt.Sprintf("%s%d/verify/", taxProfilesPath, teacher)
	if code, _ := w.Call(admin, http.MethodPost, verify, nil); code != http.StatusOK {
		t.Fatalf("verify: %d", code)
	}
	if waiting() != nil {
		t.Error("a verified profile no longer waits")
	}
	if code, _ := w.Call(admin, http.MethodPost, fmt.Sprintf("%s%d/verify/", taxProfilesPath, admin), nil); code != http.StatusForbidden {
		t.Errorf("an admin never verifies their own profile: %d", code)
	}
	if code, _ := w.Call(admin, http.MethodPost, fmt.Sprintf("%s%d/verify/", taxProfilesPath, w.Person("teacher", "", 0)), nil); code != http.StatusNotFound {
		t.Errorf("a teacher with no profile: %d", code)
	}
	if code, _ := w.Call(teacher, http.MethodGet, taxProfilesPath, nil); code != http.StatusForbidden {
		t.Errorf("only Maple's admins verify profiles: %d", code)
	}
}

// forgetTaxProfiles removes the test's teachers' tax profiles before the people themselves, since a profile keeps
// who verified it.
func forgetTaxProfiles(w *testkit.World, teachers ...int64) {
	_, _ = w.Pool.Exec(context.Background(), `DELETE FROM teacher_tax_profiles WHERE teacher_id = ANY($1)`, teachers)
}
