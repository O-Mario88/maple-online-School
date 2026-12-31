package account

import (
	"net/http"
	"strings"
	"testing"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

// Acceptance audit A100: "Share with QR" did nothing. It makes a private link that opens this passport and no other.
func TestALearnerSharesTheirPassportByAPrivateLink(t *testing.T) {
	w := testkit.New(t)
	r := chi.NewRouter()
	NewHandler(w.Pool, w.Auth.RequireUser).Mount(r)
	w.Router = r
	learner, other := w.Person("student", "", 0), w.Person("student", "", 0)
	if _, err := w.Pool.Exec(t.Context(), `INSERT INTO learner_passport_records (learner_user_id, term_label, school_name, class_label, average_score, verified, sort_order)
		VALUES ($1, 'Term 2, 2026', 'Kampala Hill School', 'S3', 78, true, 1)`, learner); err != nil {
		t.Fatal(err)
	}

	code, made := w.Call(learner, http.MethodPost, pathPassportShare, nil)
	path, _ := made["path"].(string)
	token := strings.TrimPrefix(path, "/passport/")
	if code != http.StatusCreated || !passportToken.MatchString(token) {
		t.Fatalf("make a link: %d %v", code, made)
	}
	open := func(token string) (int, map[string]any) {
		return w.Call(0, http.MethodGet, "/api/v1/passports/"+token+"/", nil)
	}
	code, seen := open(token)
	if code != http.StatusOK || len(seen["records"].([]any)) != 1 {
		t.Fatalf("a visitor opens it: %d %v", code, seen)
	}
	if code, _ := open("MLP-UG-2026-000001"); code != http.StatusNotFound {
		t.Errorf("a passport's own number opened something: %d", code)
	}
	if code, _ := open(strings.Repeat("A", 43)); code != http.StatusNotFound {
		t.Errorf("a made-up link: %d", code)
	}
	if code, _ := w.Call(w.Person("teacher", "", 0), http.MethodPost, pathPassportShare, nil); code != http.StatusForbidden {
		t.Errorf("a teacher shared a passport: %d", code)
	}
	if _, second := w.Call(other, http.MethodPost, pathPassportShare, nil); second["path"] == path {
		t.Error("two learners were given one link")
	}

	if _, err := w.Pool.Exec(t.Context(), `UPDATE passport_shares SET created_at = now() - interval '40 days', expires_at = now() - interval '1 day' WHERE learner_id = $1`, learner); err != nil {
		t.Fatal(err)
	}
	if code, body := open(token); code != http.StatusGone || body["detail"] != passportShareGone {
		t.Errorf("an old link: %d %v", code, body)
	}
}
