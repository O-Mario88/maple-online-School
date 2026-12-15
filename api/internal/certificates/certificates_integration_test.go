package certificates

import (
	"context"
	"fmt"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

func TestAnyoneChecksACertificateByItsID(t *testing.T) {
	w := testkit.New(t)
	r := chi.NewRouter()
	NewHandler(NewPostgresStore(w.Pool)).Mount(r)
	w.Router = r
	ctx := context.Background()

	holder := w.Person("student", "", 0)
	var name string
	if err := w.Pool.QueryRow(ctx, `SELECT full_name FROM accounts_user WHERE id = $1`, holder).Scan(&name); err != nil {
		t.Fatal(err)
	}
	code := fmt.Sprintf("CERT-%d", time.Now().UnixNano()%1_000_000_000)
	withdrawn := code + "-W"
	for _, c := range []struct {
		code string
		gone bool
	}{{code, false}, {withdrawn, true}} {
		if _, err := w.Pool.Exec(ctx, `
			INSERT INTO certificates (code, holder_id, title, issued_on, competencies, withdrawn_at)
			VALUES ($1, $2, 'Algebra Foundations', '2026-08-14', '{"Expanding brackets","Factorising"}', CASE WHEN $3 THEN now() END)`,
			c.code, holder, c.gone); err != nil {
			t.Fatal(err)
		}
	}

	status, got := w.Call(0, http.MethodGet, "/api/v1/certificates/"+code+"/", nil)
	if status != http.StatusOK {
		t.Fatalf("a visitor checks a certificate: %d %v", status, got)
	}
	if got["code"] != code || got["holder"] != name || got["title"] != "Algebra Foundations" || got["issuer"] != "Maple Online School" ||
		got["issued_on"] != "2026-08-14" || got["status"] != "valid" || len(got["competencies"].([]any)) != 2 {
		t.Errorf("the certificate as Maple holds it, named from the holder's account: %v", got)
	}

	if status, got := w.Call(0, http.MethodGet, "/api/v1/certificates/"+strings.ToLower(code)+"/", nil); status != http.StatusOK || got["code"] != code {
		t.Errorf("an ID typed in lower case is the same certificate: %d %v", status, got)
	}
	if _, got := w.Call(0, http.MethodGet, "/api/v1/certificates/"+withdrawn+"/", nil); got["status"] != "withdrawn" {
		t.Errorf("a withdrawn certificate says so: %v", got)
	}
	for _, missing := range []string{code + "-NONE", "x", "%20"} {
		if status, got := w.Call(0, http.MethodGet, "/api/v1/certificates/"+missing+"/", nil); status != http.StatusNotFound {
			t.Errorf("%q is no Maple certificate: %d %v", missing, status, got)
		}
	}
}
