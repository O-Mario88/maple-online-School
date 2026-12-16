// Package certificates lets anyone check a Maple certificate is genuine by the ID printed on it and in its QR
// (/verify): what it was awarded for, to whom (by their account's name), when, and whether Maple has withdrawn it.
package certificates

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"regexp"
	"strings"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

const (
	pathCertificate = "/api/v1/certificates/{code}/"
	dateLayout      = "2006-01-02"
	statusValid     = "valid"
	statusWithdrawn = "withdrawn"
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
}

type Store interface {
	ByCode(ctx context.Context, code string) (Certificate, error)
}

type PostgresStore struct{ q *dbgen.Queries }

func NewPostgresStore(pool *pgxpool.Pool) *PostgresStore { return &PostgresStore{q: dbgen.New(pool)} }

func (s *PostgresStore) ByCode(ctx context.Context, code string) (Certificate, error) {
	c, err := s.q.CertificateByCode(ctx, code)
	if errors.Is(err, pgx.ErrNoRows) {
		return Certificate{}, errNotFound
	}
	if err != nil {
		return Certificate{}, fmt.Errorf("certificate %s: %w", code, err)
	}
	status := statusValid
	if c.WithdrawnAt.Valid {
		status = statusWithdrawn
	}
	return Certificate{
		Code: c.Code, Holder: c.Holder, Title: c.Title, Issuer: c.Issuer, IssuedOn: c.IssuedOn.Time.Format(dateLayout),
		Competencies: c.Competencies, Status: status,
	}, nil
}

type Handler struct{ store Store }

func NewHandler(store Store) *Handler { return &Handler{store: store} }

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
	httpx.WriteJSON(w, http.StatusOK, c)
}

func notFound(w http.ResponseWriter) {
	httpx.WriteError(w, http.StatusNotFound, "not_found", "No Maple certificate has that ID. Check it against the certificate.")
}
