// Package usergrowth serves Maple Command › Users & Growth: the accounts on Maple, how people sign up, and what
// Maple's admins may do to an account. Every change needs a written reason and is kept in the platform's log.
//
// It never reads school counselling records, and addresses and phone numbers leave it masked.
package usergrowth

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"strconv"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
)

const (
	usersPath    = "/api/v1/command/users/"
	journeysPath = "/api/v1/signup-journeys/{journey}/"
	adminRole    = "admin"

	journeyLimit  = 60
	journeyWindow = time.Minute
)

// eat is East Africa Time, the day Maple Command's pages are counted in.
var eat = time.FixedZone("EAT", 3*60*60)

// Mailer emails the links an admin sends someone.
type Mailer interface {
	SendReset(ctx context.Context, user int64) error
	SendActivation(ctx context.Context, user int64) error
	// SendFounderVerified tells a school founder Maple has checked them and the schools they lead.
	SendFounderVerified(ctx context.Context, user int64) error
}

// Handler serves the pages.
type Handler struct {
	pool        *pgxpool.Pool
	mail        Mailer
	analytics   *Analytics
	requireUser func(http.Handler) http.Handler
	now         func() time.Time
}

// NewHandler wires the routes.
func NewHandler(pool *pgxpool.Pool, mail Mailer, analytics *Analytics, requireUser func(http.Handler) http.Handler) *Handler {
	return &Handler{pool: pool, mail: mail, analytics: analytics, requireUser: requireUser, now: time.Now}
}

// Mount registers the routes. The app reports a visitor's way through sign-up without signing in, so that one is
// open to anyone and rate limited.
func (h *Handler) Mount(r chi.Router) {
	r.With(httpx.RateLimit(journeyLimit, journeyWindow)).Put(journeysPath, h.reportJourney)
	// No limit by address here: a school's people share one, and so do a phone company's customers. A person's second
	// report inside a minute writes nothing.
	r.With(h.requireUser).Put(activityPath, h.reportActivity)
	r.Group(func(r chi.Router) {
		r.Use(h.requireUser, noStore, adminsOnly)
		r.Get(engagementPath, h.engagement)
		r.Post(engagementPath+"export/", h.exportEngagement)
		r.Get(retentionPath, h.retention)
		r.Post(retentionPath+"export/", h.exportRetention)
		r.Get(regionsPath, h.regions)
		r.Post(regionsPath+"export/", h.exportRegions)
		r.Get(usersPath, h.directory)
		r.Get(usersPath+"summary/", h.summary)
		r.Post(usersPath+"export/", h.export)
		r.Get(usersPath+"{id}/", h.person)
		r.Get(usersPath+"{id}/events/", h.events)
		r.Post(usersPath+"{id}/{action}/", h.act)
	})
}

func noStore(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		next.ServeHTTP(w, r)
	})
}

func adminsOnly(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if identity.UserFrom(r.Context()).Role != adminRole {
			httpx.WriteError(w, http.StatusForbidden, "forbidden", "Only Maple's admins use Maple Command.")
			return
		}
		next.ServeHTTP(w, r)
	})
}

// refused is a rule the request broke; it answers with its own status and code.
type refused struct {
	status int
	code   string
	detail string
}

func (e refused) Error() string { return e.detail }

var errNoUser = refused{http.StatusNotFound, "not_found", "We couldn't find that account."}

func fail(w http.ResponseWriter, what string, err error) {
	var no refused
	if errors.As(err, &no) {
		httpx.WriteError(w, no.status, no.code, no.detail)
		return
	}
	slog.Error("usergrowth: "+what, "err", err)
	httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Something went wrong. Please try again.")
}

func (h *Handler) inTx(ctx context.Context, fn func(tx pgx.Tx) error) error {
	return pgx.BeginFunc(ctx, h.pool, fn)
}

// userID reads the account in the path.
func userID(r *http.Request) (int64, error) {
	id, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	if err != nil || id <= 0 {
		return 0, errNoUser
	}
	return id, nil
}
