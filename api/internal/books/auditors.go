package books

import (
	"context"
	"errors"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/ledger"
)

// The external audit firm's read-only access (the audit and tax spec, Tier 3; phase 27k). One admin proposes a grant
// to a person's account for a fiscal year, until a date, and another approves it; either can revoke it. The auditor
// reads that year's trial balance and general ledger at /api/v1/audit/{fy}/, and every read is logged. Maple's
// admins can't be the auditor.

const (
	auditorsPath      = yearEndPath + "auditors/"
	auditorPath       = "/api/v1/audit/"
	maxGrantYears     = 2
	auditorGrantShown = 100
)

type AuditorGrant struct {
	ID         int64      `json:"id"`
	Auditor    string     `json:"auditor"`
	Email      string     `json:"email"`
	Firm       string     `json:"firm"`
	FiscalYear string     `json:"fiscal_year"`
	ExpiresOn  string     `json:"expires_on"`
	Status     string     `json:"status"`
	ProposedBy string     `json:"proposed_by"`
	ProposedAt time.Time  `json:"proposed_at"`
	ApprovedBy *string    `json:"approved_by"`
	ApprovedAt *time.Time `json:"approved_at"`
	EndedBy    *string    `json:"ended_by"`
	EndedAt    *time.Time `json:"ended_at"`
	Reads      int        `json:"reads"`
}

func (h *Handler) mountAuditorGrants(r chi.Router) {
	r.Get(auditorsPath, h.auditorGrants)
	r.Post(auditorsPath, h.proposeAuditorGrant)
	r.Post(auditorsPath+"{id}/approve/", h.approveAuditorGrant)
	r.Post(auditorsPath+"{id}/revoke/", h.revokeAuditorGrant)
}

// mountAuditor is the auditor's own read-only routes, for any signed-in person with an active grant for the year.
func (h *Handler) mountAuditor(r chi.Router) {
	r.Group(func(r chi.Router) {
		r.Use(h.requireUser, noStore, h.auditorOfYear)
		r.Get(auditorPath+"{fy}/trial-balance/", h.auditorTrialBalance)
		r.Get(auditorPath+"{fy}/ledger.csv", h.auditorLedger)
		r.Get(auditorPath+"{fy}/pack.zip", h.auditorPack)
	})
}

const grantSQL = `SELECT g.id, COALESCE(NULLIF(u.full_name, ''), u.email), u.email, g.firm, g.year_start, to_char(g.expires_on, 'YYYY-MM-DD'),
		g.status, COALESCE(NULLIF(p.full_name, ''), p.email), g.proposed_at, COALESCE(NULLIF(a.full_name, ''), a.email), g.approved_at,
		COALESCE(NULLIF(x.full_name, ''), x.email), g.ended_at, (SELECT count(*) FROM external_auditor_reads r WHERE r.grant_id = g.id)
	FROM external_auditor_grants g JOIN accounts_user u ON u.id = g.user_id JOIN accounts_user p ON p.id = g.proposed_by
	LEFT JOIN accounts_user a ON a.id = g.approved_by LEFT JOIN accounts_user x ON x.id = g.ended_by`

func grantsWhere(ctx context.Context, tx pgx.Tx, where string, args ...any) ([]AuditorGrant, error) {
	rows, err := tx.Query(ctx, grantSQL+" "+where, args...)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, func(r pgx.CollectableRow) (g AuditorGrant, err error) {
		var start time.Time
		err = r.Scan(&g.ID, &g.Auditor, &g.Email, &g.Firm, &start, &g.ExpiresOn, &g.Status, &g.ProposedBy, &g.ProposedAt,
			&g.ApprovedBy, &g.ApprovedAt, &g.EndedBy, &g.EndedAt, &g.Reads)
		g.FiscalYear = ledger.FiscalYear(start)
		return
	})
}

func auditorGrant(ctx context.Context, tx pgx.Tx, id int64) (AuditorGrant, error) {
	list, err := grantsWhere(ctx, tx, "WHERE g.id = $1", id)
	if err != nil {
		return AuditorGrant{}, err
	}
	if len(list) == 0 {
		return AuditorGrant{}, refused{http.StatusNotFound, "not_found", "There is no such grant."}
	}
	return list[0], nil
}

// auditorGrants lists the grants, newest first (?fy= for one year's).
func (h *Handler) auditorGrants(w http.ResponseWriter, r *http.Request) {
	where, args := "ORDER BY g.id DESC LIMIT $1", []any{auditorGrantShown}
	if fy := r.URL.Query().Get("fy"); fy != "" {
		start, ok := ledger.FiscalYearStart(fy)
		if !ok {
			httpx.WriteError(w, http.StatusBadRequest, "invalid", "Name the fiscal year like FY2026-27.")
			return
		}
		where, args = "WHERE g.year_start = $2 ORDER BY g.id DESC LIMIT $1", []any{auditorGrantShown, start}
	}
	var out []AuditorGrant
	err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) (err error) {
		out, err = grantsWhere(r.Context(), tx, where, args...)
		return err
	})
	if err != nil {
		fail(w, "list auditor grants", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"grants": out})
}

func (h *Handler) proposeAuditorGrant(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Email      string `json:"email"`
		Firm       string `json:"firm"`
		FiscalYear string `json:"fiscal_year"`
		ExpiresOn  string `json:"expires_on"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Send the grant's details.")
		return
	}
	in.Email, in.Firm = strings.TrimSpace(in.Email), strings.TrimSpace(in.Firm)
	start, okYear := ledger.FiscalYearStart(in.FiscalYear)
	expires, err := time.Parse(time.DateOnly, in.ExpiresOn)
	today := h.today()
	switch {
	case !okYear:
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Name the fiscal year like FY2026-27.")
		return
	case in.Firm == "" || len(in.Firm) > maxAssetText:
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Name the audit firm in under 160 characters.")
		return
	case err != nil || !expires.After(today) || expires.After(today.AddDate(maxGrantYears, 0, 0)):
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Give the date access ends, after today and within two years.")
		return
	}
	me := identity.UserFrom(r.Context()).ID
	var out AuditorGrant
	err = pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		var user int64
		var role string
		var open bool
		err := tx.QueryRow(r.Context(), `SELECT u.id, u.role, EXISTS (SELECT 1 FROM external_auditor_grants g
				WHERE g.user_id = u.id AND g.year_start = $2 AND g.status IN ('Proposed', 'Active'))
			FROM accounts_user u WHERE lower(u.email) = lower($1) AND u.is_active`, in.Email, start).Scan(&user, &role, &open)
		switch {
		case errors.Is(err, pgx.ErrNoRows):
			return refused{http.StatusNotFound, "not_found", "No active account has that email; the auditor signs up first."}
		case err != nil:
			return err
		case role == adminRole:
			return conflict("not_independent", "Maple's own admins can't be its external auditor.")
		case open:
			return conflict("granted", "That person already has access to that year, or it is waiting for approval.")
		}
		var id int64
		if err := tx.QueryRow(r.Context(), `INSERT INTO external_auditor_grants (user_id, year_start, firm, expires_on, proposed_by)
			VALUES ($1, $2, $3, $4, $5) RETURNING id`, user, start, in.Firm, expires, me).Scan(&id); err != nil {
			return err
		}
		out, err = auditorGrant(r.Context(), tx, id)
		return err
	})
	if err != nil {
		fail(w, "propose an auditor grant", err)
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, out)
}

// decideGrant locks a grant, checks it with check, applies the change and answers the grant.
func (h *Handler) decideGrant(w http.ResponseWriter, r *http.Request, what string, apply func(tx pgx.Tx, id, proposer, me int64, status string) error) {
	id, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	if err != nil || id <= 0 {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "There is no such grant.")
		return
	}
	me := identity.UserFrom(r.Context()).ID
	var out AuditorGrant
	err = pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		var proposer int64
		var status string
		err := tx.QueryRow(r.Context(), `SELECT proposed_by, status FROM external_auditor_grants WHERE id = $1 FOR UPDATE`, id).Scan(&proposer, &status)
		if errors.Is(err, pgx.ErrNoRows) {
			return refused{http.StatusNotFound, "not_found", "There is no such grant."}
		}
		if err != nil {
			return err
		}
		if err := apply(tx, id, proposer, me, status); err != nil {
			return err
		}
		out, err = auditorGrant(r.Context(), tx, id)
		return err
	})
	if err != nil {
		fail(w, what, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}

func (h *Handler) approveAuditorGrant(w http.ResponseWriter, r *http.Request) {
	h.decideGrant(w, r, "approve an auditor grant", func(tx pgx.Tx, id, proposer, me int64, status string) error {
		switch {
		case status != "Proposed":
			return conflict("decided", "That grant is already "+strings.ToLower(status)+".")
		case proposer == me:
			return refused{http.StatusForbidden, "own_request", "A second admin approves an auditor's access; you proposed this one."}
		}
		_, err := tx.Exec(r.Context(), `UPDATE external_auditor_grants SET status = 'Active', approved_by = $2, approved_at = now() WHERE id = $1`, id, me)
		return err
	})
}

// revokeAuditorGrant ends a grant waiting or active; any admin may.
func (h *Handler) revokeAuditorGrant(w http.ResponseWriter, r *http.Request) {
	h.decideGrant(w, r, "revoke an auditor grant", func(tx pgx.Tx, id, _, me int64, status string) error {
		next := map[string]string{"Proposed": "Rejected", "Active": "Revoked"}[status]
		if next == "" {
			return conflict("decided", "That grant has ended already.")
		}
		_, err := tx.Exec(r.Context(), `UPDATE external_auditor_grants SET status = $2, ended_by = $3, ended_at = now() WHERE id = $1`, id, next, me)
		return err
	})
}

type grantKey struct{}

// auditorOfYear lets the request through only for a person with an active, unexpired grant for {fy}, and logs the
// read against the grant.
func (h *Handler) auditorOfYear(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		start, ok := ledger.FiscalYearStart(chi.URLParam(r, "fy"))
		if !ok {
			httpx.WriteError(w, http.StatusNotFound, "not_found", "Name the fiscal year like FY2026-27.")
			return
		}
		var grant int64
		err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
			err := tx.QueryRow(r.Context(), `SELECT id FROM external_auditor_grants WHERE user_id = $1 AND year_start = $2
				AND status = 'Active' AND expires_on >= $3`, identity.UserFrom(r.Context()).ID, start, h.today()).Scan(&grant)
			if err != nil {
				return err
			}
			_, err = tx.Exec(r.Context(), `INSERT INTO external_auditor_reads (grant_id, path) VALUES ($1, $2)`, grant, r.URL.Path)
			return err
		})
		if errors.Is(err, pgx.ErrNoRows) {
			httpx.WriteError(w, http.StatusForbidden, "forbidden", "You have no audit access to that year.")
			return
		}
		if err != nil {
			fail(w, "check audit access", err)
			return
		}
		next.ServeHTTP(w, r.WithContext(context.WithValue(r.Context(), grantKey{}, start)))
	})
}

func auditYear(r *http.Request) time.Time {
	start, _ := r.Context().Value(grantKey{}).(time.Time)
	return start
}

func (h *Handler) auditorTrialBalance(w http.ResponseWriter, r *http.Request) {
	var tb ledger.TrialBalance
	err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) (err error) {
		tb, err = ledger.TrialBalanceFor(r.Context(), tx, auditYear(r))
		return err
	})
	if err != nil {
		fail(w, "the trial balance", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, tb)
}

func (h *Handler) auditorLedger(w http.ResponseWriter, r *http.Request) {
	start := auditYear(r)
	w.Header().Set("Content-Type", "text/csv; charset=utf-8")
	w.Header().Set("Content-Disposition", `attachment; filename="maple-general-ledger-`+ledger.FiscalYear(start)+`.csv"`)
	err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		return ledger.WriteGeneralLedger(r.Context(), tx, start, w)
	})
	if err != nil {
		fail(w, "the general ledger", err)
	}
}
