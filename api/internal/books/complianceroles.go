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

// Who holds each compliance role (the tax alerts spec, section 1: roles, not people), and the gazetted public
// holidays deadlines count down around.

type ComplianceRoleMember struct {
	ID      int64      `json:"id"`
	Role    string     `json:"role"`
	Name    string     `json:"name"`
	Email   string     `json:"email"`
	Backup  bool       `json:"backup"`
	Active  bool       `json:"active"`
	AddedAt time.Time  `json:"added_at"`
	EndedAt *time.Time `json:"ended_at"`
}

var complianceRoles = map[string]bool{ledger.RoleAccountant: true, ledger.RoleTaxOfficer: true, ledger.RoleFinanceManager: true,
	ledger.RoleCFO: true, ledger.RoleCEO: true}

func roleMembersWhere(ctx context.Context, tx pgx.Tx, where string, args ...any) ([]ComplianceRoleMember, error) {
	rows, err := tx.Query(ctx, `SELECT m.id, m.role, COALESCE(NULLIF(u.full_name, ''), u.email), u.email, m.backup, m.active, m.added_at, m.ended_at
		FROM compliance_role_members m JOIN accounts_user u ON u.id = m.user_id `+where, args...)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowToStructByPos[ComplianceRoleMember])
}

func (h *Handler) complianceRoles(w http.ResponseWriter, r *http.Request) {
	var out []ComplianceRoleMember
	err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) (err error) {
		out, err = roleMembersWhere(r.Context(), tx, "WHERE m.active ORDER BY m.role, m.backup, m.id")
		return err
	})
	if err != nil {
		fail(w, "list the compliance roles", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"members": out})
}

func (h *Handler) addComplianceRole(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Email  string `json:"email"`
		Role   string `json:"role"`
		Backup bool   `json:"backup"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil || !complianceRoles[in.Role] || strings.TrimSpace(in.Email) == "" {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Give the person's email and a role: ACCOUNTANT, TAX_OFFICER, FINANCE_MANAGER, CFO or CEO.")
		return
	}
	me := identity.UserFrom(r.Context()).ID
	var out ComplianceRoleMember
	err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		var user int64
		var held bool
		err := tx.QueryRow(r.Context(), `SELECT u.id, EXISTS (SELECT 1 FROM compliance_role_members m WHERE m.user_id = u.id AND m.role = $2 AND m.active)
			FROM accounts_user u WHERE lower(u.email) = lower($1) AND u.is_active`, strings.TrimSpace(in.Email), in.Role).Scan(&user, &held)
		switch {
		case errors.Is(err, pgx.ErrNoRows):
			return refused{http.StatusNotFound, "not_found", "No active account has that email."}
		case err != nil:
			return err
		case held:
			return conflict("held", "That person already holds that role.")
		}
		var id int64
		if err := tx.QueryRow(r.Context(), `INSERT INTO compliance_role_members (role, user_id, backup, added_by) VALUES ($1, $2, $3, $4) RETURNING id`,
			in.Role, user, in.Backup, me).Scan(&id); err != nil {
			return err
		}
		list, err := roleMembersWhere(r.Context(), tx, "WHERE m.id = $1", id)
		if err == nil {
			out = list[0]
		}
		return err
	})
	if err != nil {
		fail(w, "give a compliance role", err)
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, out)
}

func (h *Handler) endComplianceRole(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	if err != nil || id <= 0 {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "There is no such role holder.")
		return
	}
	var out ComplianceRoleMember
	err = pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		if _, err := tx.Exec(r.Context(), `UPDATE compliance_role_members SET active = false, ended_at = now() WHERE id = $1 AND active`, id); err != nil {
			return err
		}
		list, err := roleMembersWhere(r.Context(), tx, "WHERE m.id = $1", id)
		if err == nil && len(list) == 0 {
			return refused{http.StatusNotFound, "not_found", "There is no such role holder."}
		}
		if err == nil {
			out = list[0]
		}
		return err
	})
	if err != nil {
		fail(w, "end a compliance role", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}

type PublicHoliday struct {
	Day  string `json:"day"`
	Name string `json:"name"`
}

// publicHolidays lists the gazetted holidays of a year (?year=; this year by default).
func (h *Handler) publicHolidays(w http.ResponseWriter, r *http.Request) {
	year := h.today().Year()
	if y := r.URL.Query().Get("year"); y != "" {
		n, err := strconv.Atoi(y)
		if err != nil || n < 2000 || n > 9999 {
			httpx.WriteError(w, http.StatusBadRequest, "invalid", "Give the year, like 2027.")
			return
		}
		year = n
	}
	var out []PublicHoliday
	err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		rows, err := tx.Query(r.Context(), `SELECT to_char(day, 'YYYY-MM-DD'), name FROM public_holidays WHERE extract(year FROM day) = $1 ORDER BY day`, year)
		if err != nil {
			return err
		}
		out, err = pgx.CollectRows(rows, pgx.RowToStructByPos[PublicHoliday])
		return err
	})
	if err != nil {
		fail(w, "list the public holidays", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"year": year, "gazetted": out})
}

// addPublicHoliday records a gazetted holiday (Idd, an election day) and moves the open deadlines it falls on.
func (h *Handler) addPublicHoliday(w http.ResponseWriter, r *http.Request) {
	var in PublicHoliday
	err := httpx.DecodeJSON(r, &in)
	day, derr := time.Parse(time.DateOnly, in.Day)
	in.Name = strings.TrimSpace(in.Name)
	if err != nil || derr != nil || in.Name == "" || len(in.Name) > maxHolidayName {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Give the day (YYYY-MM-DD) and the holiday's name.")
		return
	}
	me := identity.UserFrom(r.Context()).ID
	err = pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		tag, err := tx.Exec(r.Context(), `INSERT INTO public_holidays (day, name, added_by) VALUES ($1, $2, $3) ON CONFLICT (day) DO NOTHING`, day, in.Name, me)
		if err != nil {
			return err
		}
		if tag.RowsAffected() == 0 {
			return conflict("exists", "That day is already a gazetted holiday.")
		}
		_, err = ledger.ScheduleObligations(r.Context(), tx, h.today())
		return err
	})
	if err != nil {
		fail(w, "add a public holiday", err)
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, PublicHoliday{Day: day.Format(time.DateOnly), Name: in.Name})
}
