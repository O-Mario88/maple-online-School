package signup

import (
	"context"
	"net/http"
	"strings"
	"testing"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/family"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

const claimsURL = "/api/v1/family/claim-codes/"

// A parent with the school's card and no account makes one with the card's code, then links their child with the same
// code (audit J01f-claim): the claim page asked for a parent account that nothing could make.
func TestAParentMakesTheirAccountWithTheSchoolsClaimCode(t *testing.T) {
	e := newEnv(t)
	family.NewHandler(family.NewPostgresStore(e.w.Pool), e.w.Auth.RequireUser).Mount(e.w.Router.(chi.Router))
	school := e.w.School("Claim Card School")
	registrar := e.w.Person("teacher", "registrar", school)
	learner := e.w.Person("student", "student", school)
	code, issued := e.w.Call(registrar, http.MethodPost, claimsURL, map[string]any{"student": learner})
	if code != http.StatusCreated {
		t.Fatalf("the registrar issues a code: %d %v", code, issued)
	}
	card := issued["code"].(string)
	t.Cleanup(func() {
		if _, err := e.w.Pool.Exec(context.Background(), `DELETE FROM parent_claim_codes WHERE student_id = $1`, learner); err != nil {
			t.Errorf("cleanup the claim code: %v", err)
		}
	})

	addr := e.email(t, "card.parent")
	sign := func(over map[string]any) (int, map[string]any) {
		body := map[string]any{"email": addr, "full_name": "Card Parent", "country_code": "UG", "password": strong, "role": "parent"}
		for k, v := range over {
			body[k] = v
		}
		return e.post("/api/v1/auth/register/", body)
	}
	for name, c := range map[string]struct {
		code string
		want int
	}{"no code": {"", 400}, "not a code": {"12", 400}, "a code no school gave": {"ZZZZ-ZZZ2", 404}} {
		if got, res := sign(map[string]any{"claim_code": c.code}); got != c.want {
			t.Errorf("a parent account with %s: %d %v, want %d", name, got, res, c.want)
		}
	}
	got, res := sign(map[string]any{"claim_code": card})
	if got != http.StatusCreated || res["role"] != "parent" || res["guardian_status"] != "not_required" {
		t.Fatalf("a parent with the card makes an account: %d %v", got, res)
	}
	parent := testkit.ID(res)

	// The code waits for them: signing up proves nothing about who reads that inbox, so the child is linked after it.
	var links int
	if err := e.w.Pool.QueryRow(t.Context(), `SELECT count(*) FROM parent_portal_parentstudentlink l
		JOIN accounts_parentprofile p ON p.id = l.parent_profile_id WHERE p.user_id = $1`, parent).Scan(&links); err != nil || links != 0 {
		t.Errorf("nothing is linked before the email is confirmed: %d %v", links, err)
	}
	mails := e.mail.to(addr)
	if len(mails) != 1 || !strings.Contains(mails[0].Body, "https://app.maple.test/claim-child") || strings.Contains(mails[0].Body, card) {
		t.Fatalf("the email says how to link the child, without the code: %+v", mails)
	}
	if got, res := e.post("/api/v1/auth/activate/", map[string]any{"token": tokenFrom(t, mails[0])}); got != http.StatusOK {
		t.Fatalf("activate: %d %v", got, res)
	}
	hash, verified := e.passwordOf(t, addr)
	if ok, err := identity.CheckPassword(strong, hash); !verified || !ok || err != nil {
		t.Errorf("the parent signs in with the password they chose: verified %v, %v %v", verified, ok, err)
	}
	if got, res := e.w.Call(parent, http.MethodPost, claimsURL+"claim/", map[string]any{"code": card}); got != http.StatusOK || res["status"] != "approved" {
		t.Errorf("the parent links their child with the same code: %d %v", got, res)
	}
	// A code that has been used makes no more accounts.
	if got, _ := sign(map[string]any{"claim_code": card, "email": e.email(t, "late.parent")}); got != http.StatusNotFound {
		t.Errorf("a used code makes an account: %d", got)
	}
}
