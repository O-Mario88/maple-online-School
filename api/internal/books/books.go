// Package books keeps Maple's own books for Maple Command › Finance: what Maple itself spends and owes,
// never a school's money. Only platform admins read or change them, and nothing here is cached.
package books

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

const (
	adminRole    = "admin"
	expensesPath = "/api/v1/command/expenses/"
)

// eat is East Africa Time, the day Maple's books are kept in.
var eat = time.FixedZone("EAT", 3*60*60)

type Handler struct {
	pool        *pgxpool.Pool
	requireUser func(http.Handler) http.Handler
	now         func() time.Time
}

func NewHandler(pool *pgxpool.Pool, requireUser func(http.Handler) http.Handler) *Handler {
	return &Handler{pool: pool, requireUser: requireUser, now: time.Now}
}

func (h *Handler) Mount(r chi.Router) {
	r.Group(func(r chi.Router) {
		r.Use(h.requireUser, noStore, adminsOnly)
		r.Get(expensesPath, h.expenses)
		r.Post(expensesPath, h.record)
		r.Post(expensesPath+"{ref}/approve/", h.approve)
		r.Post(expensesPath+"{ref}/pay/", h.pay)
		r.Post(expensesPath+"{ref}/reject/", h.reject)
		r.Get(payrollPath, h.payroll)
		r.Post(payrollPath+"staff/{ref}/salary/", h.salary)
		r.Post(payrollPath+"runs/", h.newRun)
		r.Post(payrollPath+"runs/{period}/submit/", h.submitRun)
		r.Post(payrollPath+"runs/{period}/approve/", h.approveRun)
		r.Post(payrollPath+"runs/{period}/pay/", h.payRun)
		r.Get(invoicesPath, h.invoices)
		r.Post(invoicesPath, h.raise)
		r.Post(invoicesPath+"{number}/issue/", h.issueInvoice)
		r.Post(invoicesPath+"{number}/payments/", h.payInvoice)
		r.Post(invoicesPath+"{number}/credits/", h.creditInvoice)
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
			httpx.WriteError(w, http.StatusForbidden, "forbidden", "Only Maple's admins keep Maple's books.")
			return
		}
		next.ServeHTTP(w, r)
	})
}

// today is the date in East Africa Time.
func (h *Handler) today() time.Time {
	y, m, d := h.now().In(eat).Date()
	return time.Date(y, m, d, 0, 0, 0, 0, time.UTC)
}

// inTx runs fn in one transaction with the queries bound to it.
func (h *Handler) inTx(ctx context.Context, fn func(q *dbgen.Queries) error) error {
	return pgx.BeginFunc(ctx, h.pool, func(tx pgx.Tx) error { return fn(dbgen.New(tx)) })
}

// refused is a rule the request broke; it answers with its own status and code.
type refused struct {
	status int
	code   string
	detail string
}

func (e refused) Error() string { return e.detail }

func fail(w http.ResponseWriter, what string, err error) {
	var no refused
	if errors.As(err, &no) {
		httpx.WriteError(w, no.status, no.code, no.detail)
		return
	}
	slog.Error("books: "+what, "err", err)
	httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Something went wrong. Please try again.")
}
