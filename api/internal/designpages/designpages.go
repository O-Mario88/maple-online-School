// Package designpages serves the sample pages kept in the local design database: every page's
// sample data and every image it draws, stored by `npm run db:design` (api/cmd/seed-design). The app
// on that database loads them at start-up and draws every sample page from them, so each one keeps
// its exact look. It is mounted only when DESIGN_PAGES is on, which config refuses in production and
// on any database not named *_design.
package designpages

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"strings"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
)

const (
	pagesURL  = "/api/v1/design/pages/"
	assetsURL = "/api/v1/design/assets/"
	// Images don't change between seeds; an hour saves reloading 600 of them on every page.
	assetCache = "private, max-age=3600"
)

// ErrNotFound is an image the design database doesn't hold.
var ErrNotFound = errors.New("not found")

// Store is what the handler needs from the design database.
type Store interface {
	Pages(ctx context.Context) (map[string]json.RawMessage, error)
	Asset(ctx context.Context, path string) (contentType string, body []byte, err error)
}

type PostgresStore struct{ pool *pgxpool.Pool }

func NewPostgresStore(pool *pgxpool.Pool) *PostgresStore { return &PostgresStore{pool: pool} }

func (s *PostgresStore) Pages(ctx context.Context) (map[string]json.RawMessage, error) {
	rows, err := s.pool.Query(ctx, `SELECT key, body FROM design_pages ORDER BY key`)
	if err != nil {
		return nil, fmt.Errorf("sample pages (run npm run db:design): %w", err)
	}
	defer rows.Close()
	out := map[string]json.RawMessage{}
	for rows.Next() {
		var key string
		var body []byte
		if err := rows.Scan(&key, &body); err != nil {
			return nil, fmt.Errorf("sample page: %w", err)
		}
		out[key] = body
	}
	return out, rows.Err()
}

func (s *PostgresStore) Asset(ctx context.Context, path string) (string, []byte, error) {
	var contentType string
	var body []byte
	err := s.pool.QueryRow(ctx, `SELECT content_type, body FROM design_assets WHERE path = $1`, path).Scan(&contentType, &body)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", nil, ErrNotFound
	}
	if err != nil {
		return "", nil, fmt.Errorf("sample image %s: %w", path, err)
	}
	return contentType, body, nil
}

type Handler struct{ store Store }

func NewHandler(store Store) *Handler { return &Handler{store: store} }

// Mount adds the routes. They need no sign-in: the public sample pages (the homepage, pricing) draw
// from them before anyone signs in, and they only ever hold the designs' made-up data.
func (h *Handler) Mount(r chi.Router) {
	r.Get(pagesURL, h.pages)
	r.Get(assetsURL+"*", h.asset)
}

func (h *Handler) pages(w http.ResponseWriter, r *http.Request) {
	pages, err := h.store.Pages(r.Context())
	if err != nil {
		slog.ErrorContext(r.Context(), "design pages", "err", err)
		httpx.WriteError(w, http.StatusInternalServerError, "design_pages_unavailable", "The sample pages aren't in this database. Run npm run db:design.")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, pages)
}

func (h *Handler) asset(w http.ResponseWriter, r *http.Request) {
	path := strings.TrimPrefix(chi.URLParam(r, "*"), "/")
	if path == "" || strings.Contains(path, "..") {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "No such image.")
		return
	}
	contentType, body, err := h.store.Asset(r.Context(), path)
	if errors.Is(err, ErrNotFound) {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "No such image.")
		return
	}
	if err != nil {
		slog.ErrorContext(r.Context(), "design image", "path", path, "err", err)
		httpx.WriteError(w, http.StatusInternalServerError, "design_image_unavailable", "Could not load the image.")
		return
	}
	w.Header().Set("Content-Type", contentType)
	w.Header().Set("Cache-Control", assetCache)
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(body)
}
