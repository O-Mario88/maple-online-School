// Package certificates lets anyone check a Maple certificate is genuine by the ID printed on it and in its QR
// (/verify): what it was awarded for, to whom (by their account's name), when, and whether Maple has withdrawn it.
package certificates

import (
	"context"
	"crypto/ed25519"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"regexp"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
)

const (
	pathCertificate = "/api/v1/certificates/{code}/"
	dateLayout      = "2006-01-02"
	statusValid     = "valid"
	statusWithdrawn = "withdrawn"
	kindSkills      = "skills"
	kindYear        = "year"
)

// A certificate ID as Maple prints it (the table holds the same shape).
var codeShape = regexp.MustCompile(`^[A-Z0-9][A-Z0-9-]{3,31}$`)

var errNotFound = errors.New("no such certificate")

// Certificate is what a check shows.
type Certificate struct {
	Code         string   `json:"code"`
	Holder       string   `json:"holder"`
	Title        string   `json:"title"`
	Issuer       string   `json:"issuer"`
	IssuedOn     string   `json:"issued_on"`
	Competencies []string `json:"competencies"`
	// valid, or withdrawn when Maple has withdrawn it
	Status string `json:"status"`
	// Signature is Maple's signature check: "Ed25519 · valid", "Ed25519 · does not match" or "Not signed by Maple".
	Signature string `json:"signature"`
	// Kind is skills, or year for an independent learner's year-end certificate of completion, whose lines are its
	// subjects and grades.
	Kind string `json:"kind"`

	holderID  int64
	signature string
}

type Store interface {
	ByCode(ctx context.Context, code string) (Certificate, error)
}

type PostgresStore struct{ pool *pgxpool.Pool }

func NewPostgresStore(pool *pgxpool.Pool) *PostgresStore { return &PostgresStore{pool: pool} }

func (s *PostgresStore) ByCode(ctx context.Context, code string) (Certificate, error) {
	var c Certificate
	var issued time.Time
	var withdrawn *time.Time
	var year bool
	err := s.pool.QueryRow(ctx, `SELECT c.code, u.full_name, c.title, c.issuer, c.issued_on, c.competencies, c.withdrawn_at,
		c.holder_id, c.signature, c.year IS NOT NULL FROM certificates c JOIN accounts_user u ON u.id = c.holder_id WHERE c.code = $1`, code).Scan(
		&c.Code, &c.Holder, &c.Title, &c.Issuer, &issued, &c.Competencies, &withdrawn, &c.holderID, &c.signature, &year)
	if errors.Is(err, pgx.ErrNoRows) {
		return Certificate{}, errNotFound
	}
	if err != nil {
		return Certificate{}, fmt.Errorf("certificate %s: %w", code, err)
	}
	c.IssuedOn = issued.Format(dateLayout)
	c.Status, c.Kind = statusValid, kindSkills
	if year {
		c.Kind = kindYear
	}
	if withdrawn != nil {
		c.Status = statusWithdrawn
	}
	if c.Competencies == nil {
		c.Competencies = []string{}
	}
	return c, nil
}

// signed is what Maple signs of a certificate: what it says, and to whose account it was awarded.
func signed(code string, holder int64, title, issuer, issuedOn string, competencies []string) []byte {
	body, _ := json.Marshal(struct {
		Code         string   `json:"code"`
		Holder       int64    `json:"holder"`
		Title        string   `json:"title"`
		Issuer       string   `json:"issuer"`
		IssuedOn     string   `json:"issued_on"`
		Competencies []string `json:"competencies"`
	}{code, holder, title, issuer, issuedOn, competencies})
	return body
}

// SignUnsigned signs every certificate Maple holds that has no signature yet. The API runs it as it starts, so a
// certificate is signed as Maple issued it; one changed afterwards no longer matches its signature.
func SignUnsigned(ctx context.Context, pool *pgxpool.Pool, key ed25519.PrivateKey) error {
	if key == nil {
		return nil
	}
	rows, err := pool.Query(ctx, `SELECT id, code, holder_id, title, issuer, issued_on, competencies FROM certificates WHERE signature = ''`)
	if err != nil {
		return fmt.Errorf("unsigned certificates: %w", err)
	}
	type unsigned struct {
		id   int64
		body []byte
	}
	var todo []unsigned
	for rows.Next() {
		var id, holder int64
		var code, title, issuer string
		var issued time.Time
		var competencies []string
		if err := rows.Scan(&id, &code, &holder, &title, &issuer, &issued, &competencies); err != nil {
			rows.Close()
			return fmt.Errorf("unsigned certificate: %w", err)
		}
		if competencies == nil {
			competencies = []string{}
		}
		todo = append(todo, unsigned{id, signed(code, holder, title, issuer, issued.Format(dateLayout), competencies)})
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return fmt.Errorf("unsigned certificates: %w", err)
	}
	for _, u := range todo {
		sig := base64.StdEncoding.EncodeToString(ed25519.Sign(key, u.body))
		if _, err := pool.Exec(ctx, `UPDATE certificates SET signature = $2 WHERE id = $1 AND signature = ''`, u.id, sig); err != nil {
			return fmt.Errorf("sign certificate %d: %w", u.id, err)
		}
	}
	return nil
}

type Handler struct {
	store Store
	key   ed25519.PrivateKey
}

func NewHandler(store Store) *Handler { return &Handler{store: store} }

// WithKey checks signatures against Maple's key (the Learning Passport's signing key).
func (h *Handler) WithKey(key ed25519.PrivateKey) *Handler {
	h.key = key
	return h
}

// signatureCheck is what the check says of Maple's signature on c.
func (h *Handler) signatureCheck(c Certificate) string {
	if c.signature == "" || h.key == nil {
		return "Not signed by Maple"
	}
	sig, err := base64.StdEncoding.DecodeString(c.signature)
	if err == nil && ed25519.Verify(h.key.Public().(ed25519.PublicKey), signed(c.Code, c.holderID, c.Title, c.Issuer, c.IssuedOn, c.Competencies), sig) {
		return "Ed25519 · valid"
	}
	return "Ed25519 · does not match"
}

// Mount serves the check to anyone, signed in or not.
func (h *Handler) Mount(r chi.Router) { r.Get(pathCertificate, h.check) }

func (h *Handler) check(w http.ResponseWriter, r *http.Request) {
	code := strings.ToUpper(strings.TrimSpace(chi.URLParam(r, "code")))
	if !codeShape.MatchString(code) {
		notFound(w)
		return
	}
	c, err := h.store.ByCode(r.Context(), code)
	if errors.Is(err, errNotFound) {
		notFound(w)
		return
	}
	if err != nil {
		slog.Error("certificates", "err", err)
		httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Something went wrong. Please try again.")
		return
	}
	c.Signature = h.signatureCheck(c)
	httpx.WriteJSON(w, http.StatusOK, c)
}

func notFound(w http.ResponseWriter) {
	httpx.WriteError(w, http.StatusNotFound, "not_found", "No Maple certificate has that ID. Check it against the certificate.")
}
