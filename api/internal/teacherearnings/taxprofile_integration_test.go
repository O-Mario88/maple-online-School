package teacherearnings

import (
	"context"
	"net/http"
	"testing"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

// A teacher states their tax classification and TIN, sees whether it is verified, and changing it needs verifying
// again (Edwin's audit and WHT spec, 12 Dec 2026; phase 27d).
func TestATeacherSubmitsTheirTaxProfile(t *testing.T) {
	w := testkit.New(t)
	r := chi.NewRouter()
	NewHandler(w.Pool, w.Auth.RequireUser).Mount(r)
	w.Router = r
	teacher := w.Person("teacher", "", 0)
	t.Cleanup(func() {
		_, _ = w.Pool.Exec(context.Background(), `DELETE FROM teacher_tax_profiles WHERE teacher_id = $1`, teacher)
	})

	if code, out := w.Call(teacher, http.MethodGet, taxProfilePath, nil); code != http.StatusOK || out["profile"] != nil {
		t.Fatalf("no profile yet: %d %v", code, out)
	}
	if code, out := w.Call(teacher, http.MethodPut, taxProfilePath, map[string]any{"classification": "RESIDENT_INDIVIDUAL", "tin": "12"}); code != http.StatusBadRequest {
		t.Errorf("a TIN has 10 digits: %d %v", code, out)
	}
	code, out := w.Call(teacher, http.MethodPut, taxProfilePath, map[string]any{"classification": "RESIDENT_INDIVIDUAL", "tin": "1000000001"})
	if code != http.StatusOK {
		t.Fatalf("submit: %d %v", code, out)
	}
	p, _ := out["profile"].(map[string]any)
	if p["wht_rate_bp"] != float64(600) || p["verified_at"] != nil {
		t.Errorf("a resident's profile sets 6%% and waits for verification: %v", p)
	}

	admin := w.Person("admin", "", 0)
	if _, err := w.Pool.Exec(t.Context(), `UPDATE teacher_tax_profiles SET verified_by = $2, verified_at = now() WHERE teacher_id = $1`, teacher, admin); err != nil {
		t.Fatal(err)
	}
	if _, out := w.Call(teacher, http.MethodGet, taxProfilePath, nil); out["profile"].(map[string]any)["verified_at"] == nil {
		t.Errorf("the verification shows: %v", out)
	}
	if _, out := w.Call(teacher, http.MethodPut, taxProfilePath, map[string]any{"classification": "NON_RESIDENT"}); out["profile"].(map[string]any)["verified_at"] != nil {
		t.Errorf("changing the profile needs verifying again: %v", out)
	}
	if code, _ := w.Call(admin, http.MethodPut, taxProfilePath, map[string]any{"classification": "NON_RESIDENT"}); code != http.StatusForbidden {
		t.Errorf("only teachers keep a tax profile here: %d", code)
	}
}
