// Package onboarding serves School admin › Onboarding, the four-step wizard that sets a school up on Maple: its
// profile and branding (creating the school when the account has none yet), the curriculum template it follows, the
// roster it imports and the plan it chooses. The wizard keeps where the school stands in school_onboarding; the
// school's details go where the rest of Maple reads them (the institution, and the School Profile's draft). Choosing
// a plan starts no subscription and charges nothing: Maple verifies the school and agrees the contract first.
package onboarding

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"slices"
	"strconv"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/roles"
)

const (
	pagePath   = "/api/v1/schools/onboarding/"
	schoolPath = "/api/v1/schools/{school}/onboarding/"
)

// Pictures signs links to the school's logo and banner.
type Pictures interface {
	File(id string) string
}

type Handler struct {
	pool        *pgxpool.Pool
	pictures    Pictures
	requireUser func(http.Handler) http.Handler
}

func NewHandler(pool *pgxpool.Pool, pictures Pictures, requireUser func(http.Handler) http.Handler) *Handler {
	return &Handler{pool: pool, pictures: pictures, requireUser: requireUser}
}

func (h *Handler) Mount(r chi.Router) {
	r.Group(func(r chi.Router) {
		r.Use(h.requireUser, noStore)
		r.Get(pagePath, h.page)
		r.Post(pagePath+"profile/", h.saveProfile)
		r.Put(schoolPath+"curriculum/", h.chooseCurriculum)
		r.Put(schoolPath+"import/", h.finishImport)
		r.Post(schoolPath+"classes/", h.importClasses)
		r.Put(schoolPath+"plan/", h.choosePlan)
	})
}

func noStore(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		next.ServeHTTP(w, r)
	})
}

// refusal is an answer worded for the person.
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

var errNotLeader = forbidden("Only the school's leaders set it up on Maple.")

// answer writes err as the refusal it is, or as a server error.
func answer(w http.ResponseWriter, action string, err error) {
	var r refusal
	if errors.As(err, &r) {
		httpx.WriteError(w, r.status, r.code, r.detail)
		return
	}
	slog.Error("onboarding", "action", action, "err", err)
	httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Something went wrong. Please try again.")
}

// led is the schools the person leads, oldest first.
func led(ctx context.Context, q pgx.Tx, user int64) ([]int64, error) {
	rows, err := q.Query(ctx, `SELECT DISTINCT institution_id FROM institutions_institutionmembership
		WHERE user_id = $1 AND status = 'active' AND role = ANY($2) ORDER BY institution_id`, user, roles.Leaders)
	if err != nil {
		return nil, fmt.Errorf("the schools they lead: %w", err)
	}
	return pgx.CollectRows(rows, pgx.RowTo[int64])
}

// mayCreate is true for an account that may found a school: a school account Maple has verified, or Maple's admins.
func mayCreate(ctx context.Context, q pgx.Tx, user identity.User) (bool, error) {
	if user.Role == "admin" {
		return true, nil
	}
	if user.Role != "institution" {
		return false, nil
	}
	var ok bool
	if err := q.QueryRow(ctx, `SELECT verified_at IS NOT NULL FROM accounts_user WHERE id = $1`, user.ID).Scan(&ok); err != nil {
		return false, fmt.Errorf("the account's verification: %w", err)
	}
	return ok, nil
}

// leading checks the person leads the school in the path.
func leading(ctx context.Context, tx pgx.Tx, r *http.Request) (int64, error) {
	id, err := strconv.ParseInt(chi.URLParam(r, "school"), 10, 64)
	if err != nil || id <= 0 {
		return 0, refusal{status: http.StatusNotFound, code: "not_found", detail: "Not found."}
	}
	schools, err := led(ctx, tx, identity.UserFrom(r.Context()).ID)
	if err != nil {
		return 0, err
	}
	if !slices.Contains(schools, id) {
		return 0, errNotLeader
	}
	return id, nil
}
