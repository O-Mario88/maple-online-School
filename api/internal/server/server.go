// Package server assembles the HTTP router: shared middleware, health check,
// each module's routes, and JSON errors for anything else.
package server

import (
	"context"
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"
	"github.com/go-chi/cors"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
)

const (
	requestTimeout = 30 * time.Second
	healthTimeout  = 2 * time.Second
)

// Pinger checks that the database answers.
type Pinger interface {
	Ping(ctx context.Context) error
}

// Options configures the router.
type Options struct {
	Pinger            Pinger
	CORSOrigins       []string
	TrustProxyHeaders bool
	// Meter times every request for the cell this server is in; nil where it belongs to none.
	Meter   func(http.Handler) http.Handler
	Modules []func(chi.Router)
}

// NewRouter builds the service's HTTP handler.
func NewRouter(opts Options) (http.Handler, error) {
	r := chi.NewRouter()
	r.Use(middleware.RequestID)
	if opts.TrustProxyHeaders {
		r.Use(middleware.RealIP)
	}
	if opts.Meter != nil {
		r.Use(opts.Meter)
	}
	r.Use(middleware.Logger, middleware.Recoverer, middleware.Timeout(requestTimeout))
	r.Use(keepNoCopies)
	r.Use(cors.Handler(cors.Options{
		AllowedOrigins: opts.CORSOrigins,
		AllowedMethods: []string{http.MethodGet, http.MethodPost, http.MethodPut, http.MethodPatch, http.MethodDelete, http.MethodOptions},
		AllowedHeaders: []string{"Authorization", "Content-Type", "Idempotency-Key", "If-Match", "X-Maple-School"},
		// Menu saves read the revision back from the ETag as well as the body.
		ExposedHeaders: []string{"ETag"},
		MaxAge:         300,
	}))

	r.Get("/api/health/", health(opts.Pinger))
	for _, mount := range opts.Modules {
		mount(r)
	}

	r.NotFound(func(w http.ResponseWriter, _ *http.Request) {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Not found.")
	})
	r.MethodNotAllowed(func(w http.ResponseWriter, _ *http.Request) {
		httpx.WriteError(w, http.StatusMethodNotAllowed, "method_not_allowed", "This action isn't available.")
	})
	return r, nil
}

func health(p Pinger) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		ctx, cancel := context.WithTimeout(r.Context(), healthTimeout)
		defer cancel()
		if err := p.Ping(ctx); err != nil {
			httpx.WriteJSON(w, http.StatusServiceUnavailable, map[string]string{"status": "degraded", "database": "unreachable"})
			return
		}
		httpx.WriteJSON(w, http.StatusOK, map[string]string{"status": "ok", "database": "ok"})
	}
}

// keepNoCopies tells browsers and shared devices to keep no copy of what a signed-in person is sent: a phone a family
// shares, or a guardian since removed, must not find a child's record in it. Nor what anyone sends in is answered with,
// signed in or not: signing in is answered with tokens. A handler whose answer may be kept says so.
func keepNoCopies(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		reads := r.Method == http.MethodGet || r.Method == http.MethodHead || r.Method == http.MethodOptions
		if r.Header.Get("Authorization") != "" || !reads {
			w.Header().Set("Cache-Control", "private, no-store")
		}
		next.ServeHTTP(w, r)
	})
}
