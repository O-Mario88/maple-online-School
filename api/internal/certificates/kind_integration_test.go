package certificates

import (
	"context"
	"fmt"
	"net/http"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

// A year-end certificate of completion lists subjects and grades, not skills (Edwin, 23 Dec 2026), so the check says
// which kind it is.
func TestACertificateSaysWhetherItIsAYearsCompletion(t *testing.T) {
	w := testkit.New(t)
	r := chi.NewRouter()
	NewHandler(NewPostgresStore(w.Pool)).Mount(r)
	w.Router = r
	ctx := context.Background()
	holder := w.Person("student", "", 0)
	n := time.Now().UnixNano() % 1_000_000_000
	skills, year := fmt.Sprintf("CERT-K%d", n), fmt.Sprintf("CERT-Y%d", n)
	if _, err := w.Pool.Exec(ctx, `INSERT INTO certificates (code, holder_id, title, issued_on, competencies) VALUES ($1, $2, 'Algebra', '2026-08-14', '{}')`, skills, holder); err != nil {
		t.Fatal(err)
	}
	if _, err := w.Pool.Exec(ctx, `INSERT INTO certificates (code, holder_id, title, issued_on, competencies, class_level_id, year)
		VALUES ($1, $2, 'S2 2026: certificate of completion', '2026-12-05', '{"Physics: B, Very Good (71.0 of 100)"}', $3, 2026)`, year, holder, w.ClassLevelNamed("S2")); err != nil {
		t.Fatal(err)
	}
	if _, got := w.Call(0, http.MethodGet, "/api/v1/certificates/"+skills+"/", nil); got["kind"] != "skills" {
		t.Errorf("a skills certificate: %v", got["kind"])
	}
	if _, got := w.Call(0, http.MethodGet, "/api/v1/certificates/"+year+"/", nil); got["kind"] != "year" {
		t.Errorf("a year's certificate: %v", got["kind"])
	}
}
