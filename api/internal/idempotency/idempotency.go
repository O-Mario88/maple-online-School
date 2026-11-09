// Package idempotency gives a POST sent with an Idempotency-Key one effect. The app sends one key
// per intent (one press of "Send", kept for retries), so a double-click, a double tap or a retry
// after a lost reply reaches the server twice with the same key. The first request runs; the others
// get its stored answer instead of saving the record again (audit TC-002, DS-011).
//
// Keys belong to the signed-in person and are remembered for a day. Only a successful (2xx) answer
// is stored: a refused or failed request saved nothing, so a retry with its key runs again.
// Requests without the header are not touched.
package idempotency

import (
	"bytes"
	"context"
	"crypto/sha256"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

const (
	// Header is the request header that carries the key.
	Header = "Idempotency-Key"
	// ReplayedHeader marks an answer that was stored from an earlier request.
	ReplayedHeader = "Idempotent-Replayed"
	maxKeyLength   = 255
	maxBodyBytes   = 1 << 20 // the same limit httpx.DecodeJSON applies
	remembered     = 24 * time.Hour
	waitStep       = 50 * time.Millisecond
	waitLimit      = 10 * time.Second
	saveTimeout    = 5 * time.Second
)

// Guard stores the first answer to each keyed POST.
type Guard struct {
	q *dbgen.Queries
}

// New returns a guard that keeps its answers in the database (table idempotent_requests).
func New(pool *pgxpool.Pool) *Guard {
	return &Guard{q: dbgen.New(pool)}
}

// After signs the person in with requireUser and then applies the guard, so keys are per person.
// Modules take the result wherever they took requireUser.
func (g *Guard) After(requireUser func(http.Handler) http.Handler) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler { return requireUser(g.Middleware(next)) }
}

// request is one keyed POST: who sent it, its key, and what it asked for.
type request struct {
	user  int64
	key   string
	route string
	hash  []byte
}

// Middleware runs a keyed POST once and answers repeats from the store. It must run after sign-in.
func (g *Guard) Middleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		key := strings.TrimSpace(r.Header.Get(Header))
		user := identity.UserFrom(r.Context())
		if r.Method != http.MethodPost || key == "" || user.ID == 0 {
			next.ServeHTTP(w, r)
			return
		}
		if len(key) > maxKeyLength {
			httpx.WriteError(w, http.StatusBadRequest, "invalid", "The Idempotency-Key header can be at most 255 characters.")
			return
		}
		body, err := io.ReadAll(io.LimitReader(r.Body, maxBodyBytes+1))
		if err != nil {
			httpx.WriteError(w, http.StatusBadRequest, "invalid", "The request body could not be read.")
			return
		}
		if len(body) > maxBodyBytes {
			httpx.WriteError(w, http.StatusRequestEntityTooLarge, "too_large", "The request is too large.")
			return
		}
		r.Body = io.NopCloser(bytes.NewReader(body))
		route := r.Method + " " + r.URL.RequestURI()
		sum := sha256.Sum256(append([]byte(route+"\n"), body...))
		g.serve(w, r, next, request{user: user.ID, key: key, route: route, hash: sum[:]})
	})
}

// serve runs the request if it is the first with its key, otherwise waits for the first to finish
// and answers as it did.
func (g *Guard) serve(w http.ResponseWriter, r *http.Request, next http.Handler, req request) {
	ctx := r.Context()
	deadline := time.Now().Add(waitLimit)
	for {
		claimed, err := g.claim(ctx, req)
		if err != nil {
			serverError(w, "claim idempotency key", err)
			return
		}
		if claimed {
			g.run(w, r, next, req)
			return
		}
		row, err := g.q.GetIdempotentRequest(ctx, dbgen.GetIdempotentRequestParams{UserID: req.user, Key: req.key})
		switch {
		case errors.Is(err, pgx.ErrNoRows):
			// The first request failed and let go of the key: claim it again.
		case err != nil:
			serverError(w, "read idempotency key", err)
			return
		case row.Route != req.route || !bytes.Equal(row.RequestHash, req.hash):
			httpx.WriteError(w, http.StatusUnprocessableEntity, "idempotency_key_reused", "This Idempotency-Key was already used for a different request.")
			return
		case row.Status.Valid:
			replay(w, row)
			return
		}
		if time.Now().After(deadline) {
			httpx.WriteError(w, http.StatusConflict, "in_progress", "The first request with this Idempotency-Key is still running. Try again in a moment.")
			return
		}
		select {
		case <-ctx.Done():
			return
		case <-time.After(waitStep):
		}
	}
}

// claim forgets the person's expired keys, then takes this key if no other request has it.
func (g *Guard) claim(ctx context.Context, req request) (bool, error) {
	expired := pgtype.Timestamptz{Time: time.Now().Add(-remembered), Valid: true}
	if err := g.q.ForgetExpiredIdempotentRequests(ctx, dbgen.ForgetExpiredIdempotentRequestsParams{UserID: req.user, CreatedAt: expired}); err != nil {
		return false, fmt.Errorf("forget expired keys: %w", err)
	}
	rows, err := g.q.ClaimIdempotentRequest(ctx, dbgen.ClaimIdempotentRequestParams{UserID: req.user, Key: req.key, Route: req.route, RequestHash: req.hash})
	if err != nil {
		return false, fmt.Errorf("claim key: %w", err)
	}
	return rows == 1, nil
}

// run calls the handler, then stores a successful answer or lets go of the key. The store is
// written even when the person's connection has gone (a closed tab, an aborted request), because
// the record was saved and a retry must get it back.
func (g *Guard) run(w http.ResponseWriter, r *http.Request, next http.Handler, req request) {
	rec := &recorder{ResponseWriter: w, status: http.StatusOK}
	finished := false
	defer func() {
		if !finished { // the handler panicked; the router's recoverer answers
			g.release(req)
		}
	}()
	next.ServeHTTP(rec, r)
	finished = true
	if rec.status < 200 || rec.status > 299 {
		g.release(req)
		return
	}
	ctx, cancel := context.WithTimeout(context.WithoutCancel(r.Context()), saveTimeout)
	defer cancel()
	err := g.q.SaveIdempotentResponse(ctx, dbgen.SaveIdempotentResponseParams{
		UserID: req.user, Key: req.key, Status: pgtype.Int4{Int32: int32(rec.status), Valid: true},
		ContentType: rec.Header().Get("Content-Type"), Body: rec.body.Bytes(),
	})
	if err != nil {
		slog.Error("store idempotent answer", "err", err, "route", req.route)
		g.release(req)
	}
}

func (g *Guard) release(req request) {
	ctx, cancel := context.WithTimeout(context.Background(), saveTimeout)
	defer cancel()
	if err := g.q.ReleaseIdempotentRequest(ctx, dbgen.ReleaseIdempotentRequestParams{UserID: req.user, Key: req.key}); err != nil {
		slog.Error("release idempotency key", "err", err, "route", req.route)
	}
}

func replay(w http.ResponseWriter, row dbgen.GetIdempotentRequestRow) {
	if row.ContentType != "" {
		w.Header().Set("Content-Type", row.ContentType)
	}
	w.Header().Set(ReplayedHeader, "true")
	w.WriteHeader(int(row.Status.Int32))
	if _, err := w.Write(row.Body); err != nil {
		slog.Error("write idempotent answer", "err", err)
	}
}

func serverError(w http.ResponseWriter, what string, err error) {
	slog.Error(what, "err", err)
	httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Something went wrong. Please try again.")
}

// recorder passes the answer through to the client and keeps a copy to store.
type recorder struct {
	http.ResponseWriter
	status      int
	wroteHeader bool
	body        bytes.Buffer
}

func (r *recorder) WriteHeader(status int) {
	if r.wroteHeader {
		return
	}
	r.wroteHeader = true
	r.status = status
	r.ResponseWriter.WriteHeader(status)
}

func (r *recorder) Write(b []byte) (int, error) {
	if !r.wroteHeader {
		r.WriteHeader(http.StatusOK)
	}
	r.body.Write(b)
	n, err := r.ResponseWriter.Write(b)
	if err != nil {
		return n, fmt.Errorf("write response: %w", err)
	}
	return n, nil
}
