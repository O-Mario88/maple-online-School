// Package schoolplan serves School admin › Subscription & Billing: a school's Maple plan as its leaders and registrar
// see it. The page reads the contract (the plan version the school signed, so a later price never changes it), the
// term it bills, the learners using a licence, this term's usage against the plan's allowances, the invoices Maple
// raised for the school and the next one, and the school's billing details. The headteacher or deputy changes the
// plan: an upgrade applies now and the rest of the term's difference goes on the next invoice; a cheaper plan waits
// for the renewal. Figures the records can't reproduce (licences, usage and records from before Maple) are brought
// forward per term under page "subscription" (school_brought_forward).
package schoolplan

import (
	"errors"
	"log/slog"
	"net/http"
	"slices"
	"strconv"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/roles"
)

const basePath = "/api/v1/schools/{school}/subscription/"

// changers sign the school up to a different plan: the headteacher and deputy.
var changers = []string{"headteacher", "deputy"}

// kampala is the school's day: terms, renewals and upgrades count days in East Africa Time.
var kampala = time.FixedZone("EAT", 3*60*60)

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
		r.Use(h.requireUser, noStore)
		r.Get(basePath, h.page)
		r.Put(basePath+"billing/", h.billing)
		r.Post(basePath+"change/", h.change)
		r.Post(basePath+"seats/", h.seats)
	})
}

func noStore(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		next.ServeHTTP(w, r)
	})
}

// today is the school's calendar day, as a UTC midnight.
func (h *Handler) today() time.Time {
	y, m, d := h.now().In(kampala).Date()
	return time.Date(y, m, d, 0, 0, 0, 0, time.UTC)
}

// viewer is who is asking: the school in the path and the roles they hold there.
type viewer struct {
	id     int64
	school int64
	roles  []string
}

func (v viewer) any(group []string) bool {
	return slices.ContainsFunc(v.roles, func(r string) bool { return slices.Contains(group, r) })
}

// canChange is whether they may change the plan; canBill whether they may change the billing details.
func (v viewer) canChange() bool { return v.any(changers) }
func (v viewer) canBill() bool   { return v.any(roles.Finance) }

// viewer is the signed-in person when they run the school in the path; it answers for itself otherwise.
func (h *Handler) viewer(w http.ResponseWriter, r *http.Request) (viewer, bool) {
	school, err := strconv.ParseInt(chi.URLParam(r, "school"), 10, 64)
	if err != nil || school <= 0 {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Not found.")
		return viewer{}, false
	}
	me := identity.UserFrom(r.Context()).ID
	rows, err := h.pool.Query(r.Context(), `SELECT role FROM institutions_institutionmembership
		WHERE institution_id = $1 AND user_id = $2 AND status = 'active'`, school, me)
	if err != nil {
		serverError(w, "viewer roles", err)
		return viewer{}, false
	}
	defer rows.Close()
	v := viewer{id: me, school: school}
	for rows.Next() {
		var role string
		if err := rows.Scan(&role); err != nil {
			serverError(w, "viewer roles", err)
			return viewer{}, false
		}
		v.roles = append(v.roles, role)
	}
	if err := rows.Err(); err != nil {
		serverError(w, "viewer roles", err)
		return viewer{}, false
	}
	if !v.any(roles.Admissions) {
		httpx.WriteError(w, http.StatusForbidden, "permission_denied", "Only the school's leaders and registrar see its Maple plan.")
		return viewer{}, false
	}
	return v, true
}

func serverError(w http.ResponseWriter, action string, err error) {
	slog.Error("schoolplan: "+action, "err", err)
	httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Something went wrong. Please try again.")
}

// refusal is an answer the school can act on: a status, a code and what to do.
type refusal struct {
	status       int
	code, detail string
}

func (e refusal) Error() string { return e.detail }

func invalid(detail string) refusal {
	return refusal{status: http.StatusBadRequest, code: "invalid", detail: detail}
}

func forbidden(detail string) refusal {
	return refusal{status: http.StatusForbidden, code: "permission_denied", detail: detail}
}

// answer writes err as the refusal it is, or as a server error.
func answer(w http.ResponseWriter, action string, err error) {
	var no refusal
	if errors.As(err, &no) {
		httpx.WriteError(w, no.status, no.code, no.detail)
		return
	}
	serverError(w, action, err)
}
