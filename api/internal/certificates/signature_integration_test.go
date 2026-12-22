package certificates

import (
	"context"
	"crypto/ed25519"
	"crypto/sha256"
	"fmt"
	"net/http"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

// Audit D-13: the approved /verify page shows Maple's signature check, so a certificate carries Maple's Ed25519
// signature over what it says, and the check reports whether it still holds.
func TestACertificateCarriesMaplesSignature(t *testing.T) {
	w := testkit.New(t)
	seed := sha256.Sum256([]byte("certificate test key"))
	key := ed25519.NewKeyFromSeed(seed[:])
	r := chi.NewRouter()
	NewHandler(NewPostgresStore(w.Pool)).WithKey(key).Mount(r)
	w.Router = r
	ctx := context.Background()

	holder := w.Person("student", "", 0)
	code := fmt.Sprintf("CERT-S%d", time.Now().UnixNano()%1_000_000_000)
	if _, err := w.Pool.Exec(ctx, `INSERT INTO certificates (code, holder_id, title, issued_on, competencies)
		VALUES ($1, $2, 'Algebra Foundations', '2026-08-14', '{"Factorising"}')`, code, holder); err != nil {
		t.Fatal(err)
	}
	if _, got := w.Call(0, http.MethodGet, "/api/v1/certificates/"+code+"/", nil); got["signature"] != "Not signed by Maple" {
		t.Errorf("before Maple signs it: %v", got["signature"])
	}
	if err := SignUnsigned(ctx, w.Pool, key); err != nil {
		t.Fatal(err)
	}
	if _, got := w.Call(0, http.MethodGet, "/api/v1/certificates/"+code+"/", nil); got["signature"] != "Ed25519 · valid" {
		t.Errorf("a certificate Maple signed: %v", got["signature"])
	}
	if _, err := w.Pool.Exec(ctx, `UPDATE certificates SET title = 'Calculus' WHERE code = $1`, code); err != nil {
		t.Fatal(err)
	}
	if err := SignUnsigned(ctx, w.Pool, key); err != nil {
		t.Fatal(err)
	}
	if _, got := w.Call(0, http.MethodGet, "/api/v1/certificates/"+code+"/", nil); got["signature"] != "Ed25519 · does not match" {
		t.Errorf("a certificate changed after Maple signed it: %v", got["signature"])
	}
}
