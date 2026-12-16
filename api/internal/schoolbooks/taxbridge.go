package schoolbooks

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"strconv"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/finaccess"
	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
)

// A taxable school's book-to-tax bridge (Edwin's school payroll spec, section 4, Tier 2; phase 29f). The fiscal year
// runs July to June and is named by the year it ends. Surplus is the year's income less expenses on the school's own
// ledger; the expense accounts the Bursar marks as add-backs go back in; wear and tear on the year's pools at the
// class rates in force comes off; what is left is chargeable income. A company pays 30% of it, half provisionally by
// 31 December (month 6) and the balance by 30 June (month 12). A school whose URA exemption ruling covers the year owes
// no income tax, though PAYE and NSSF still apply; a sole proprietor's tax is personal, at individual rates.

const (
	treatmentAllowed = "ALLOWED"
	treatmentAddBack = "ADD_BACK"
	// companyRateBP is the corporate income tax rate (ITA s.4 and the Second Schedule, Part III).
	companyRateBP  = 3000
	fiscalYearMin  = 2000
	fiscalYearMax  = 2200
	provisionalPct = 50
)

// fiscalYear answers the first and last day of the July–June year ending in June of fy.
func fiscalYear(fy int) (time.Time, time.Time) {
	return time.Date(fy-1, time.July, 1, 0, 0, 0, 0, time.UTC), time.Date(fy, time.June, 30, 0, 0, 0, 0, time.UTC)
}

// setTaxTreatment marks an expense account as allowed or as an add-back.
func (h *Handler) setTaxTreatment(w http.ResponseWriter, r *http.Request) {
	school, ok := h.finance(w, r, finaccess.Edit)
	if !ok {
		return
	}
	var in struct {
		Account   int64  `json:"account_id"`
		Treatment string `json:"treatment"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil || (in.Treatment != treatmentAllowed && in.Treatment != treatmentAddBack) {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "The treatment is ALLOWED or ADD_BACK.")
		return
	}
	var kind, code string
	err := h.pool.QueryRow(r.Context(), `SELECT kind, code FROM fin_accounts WHERE school_id = $1 AND id = $2`, school, in.Account).Scan(&kind, &code)
	switch {
	case errors.Is(err, pgx.ErrNoRows):
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Not found.")
		return
	case err != nil:
		serverError(w, "tax treatment", err)
		return
	case kind != "expense":
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Only expense accounts are added back for tax.")
		return
	}
	if _, err := h.pool.Exec(r.Context(), `UPDATE fin_accounts SET tax_treatment = $3 WHERE school_id = $1 AND id = $2`, school, in.Account, in.Treatment); err != nil {
		serverError(w, "tax treatment", err)
		return
	}
	h.record(r, school, "tax_treatment_set", "account", in.Account, code, nil, in)
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"account_id": in.Account, "code": code, "treatment": in.Treatment})
}

// Pool is one wear and tear pool for a year.
type Pool struct {
	Class      int   `json:"class"`
	OpeningWDV int64 `json:"opening_wdv_ugx"`
	Additions  int64 `json:"additions_ugx"`
	RateBP     int64 `json:"rate_bp"`
	Allowance  int64 `json:"allowance_ugx"`
}

// setAllowances replaces the year's wear and tear pools.
func (h *Handler) setAllowances(w http.ResponseWriter, r *http.Request) {
	school, ok := h.finance(w, r, finaccess.Edit)
	if !ok {
		return
	}
	var in struct {
		FY    int    `json:"fy"`
		Pools []Pool `json:"pools"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil || in.FY < fiscalYearMin || in.FY > fiscalYearMax {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Send the fiscal year (the year it ends) and its pools.")
		return
	}
	start, _ := fiscalYear(in.FY)
	err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		if _, err := tx.Exec(r.Context(), `DELETE FROM school_wear_and_tear_pools WHERE school_id = $1 AND fiscal_year = $2`, school, in.FY); err != nil {
			return err
		}
		for _, p := range in.Pools {
			var known bool
			if err := tx.QueryRow(r.Context(), `SELECT EXISTS (SELECT 1 FROM capital_allowance_classes WHERE class = $1 AND effective_from <= $2)`, p.Class, start).Scan(&known); err != nil {
				return err
			}
			if !known || p.OpeningWDV < 0 || p.Additions < 0 {
				return refusal{http.StatusBadRequest, "invalid", "Class " + strconv.Itoa(p.Class) + " isn't a wear and tear class, or a value is negative."}
			}
			if _, err := tx.Exec(r.Context(), `INSERT INTO school_wear_and_tear_pools (school_id, fiscal_year, class, opening_wdv_ugx, additions_ugx, recorded_by)
				VALUES ($1, $2, $3, $4, $5, $6)`, school, in.FY, p.Class, p.OpeningWDV, p.Additions, identity.UserFrom(r.Context()).ID); err != nil {
				if isDuplicate(err) {
					return refusal{http.StatusBadRequest, "invalid", "Each class appears once."}
				}
				return err
			}
		}
		return nil
	})
	var ref refusal
	switch {
	case errors.As(err, &ref):
		httpx.WriteError(w, ref.status, ref.code, ref.detail)
	case err != nil:
		serverError(w, "wear and tear pools", err)
	default:
		h.record(r, school, "wear_and_tear_set", "fiscal_year", int64(in.FY), strconv.Itoa(in.FY), nil, in)
		httpx.WriteJSON(w, http.StatusOK, map[string]any{"fy": in.FY, "pools": in.Pools})
	}
}

// Instalment is one provisional payment.
type Instalment struct {
	Due    string `json:"due"`
	Amount int64  `json:"amount_ugx"`
}

// Bridge is a school's year from book surplus to income tax.
type Bridge struct {
	FY          int          `json:"fy"`
	LegalForm   string       `json:"legal_form"`
	Exempt      bool         `json:"exempt"`
	Income      int64        `json:"income_ugx"`
	Expenses    int64        `json:"expenses_ugx"`
	Surplus     int64        `json:"surplus_ugx"`
	AddBacks    int64        `json:"add_backs_ugx"`
	WearAndTear int64        `json:"wear_and_tear_ugx"`
	Pools       []Pool       `json:"pools"`
	Chargeable  int64        `json:"chargeable_income_ugx"`
	Tax         int64        `json:"tax_ugx"`
	Basis       string       `json:"basis"`
	Instalments []Instalment `json:"instalments"`
}

func schoolBridge(ctx context.Context, tx pgx.Tx, school int64, fy int) (Bridge, error) {
	b := Bridge{FY: fy, Pools: []Pool{}, Instalments: []Instalment{}}
	p, found, err := taxProfile(ctx, tx, school)
	if err != nil {
		return b, err
	}
	if !found || !p.Verified {
		return b, errProfileUnverified
	}
	start, end := fiscalYear(fy)
	err = tx.QueryRow(ctx, `SELECT
			COALESCE(sum(e.credit_minor - e.debit_minor) FILTER (WHERE a.kind = 'income'), 0)::bigint,
			COALESCE(sum(e.debit_minor - e.credit_minor) FILTER (WHERE a.kind = 'expense'), 0)::bigint,
			COALESCE(sum(e.debit_minor - e.credit_minor) FILTER (WHERE a.kind = 'expense' AND a.tax_treatment = 'ADD_BACK'), 0)::bigint
		FROM fin_entries e JOIN fin_journals j ON j.id = e.journal_id JOIN fin_accounts a ON a.id = e.account_id
		WHERE j.school_id = $1 AND (j.created_at AT TIME ZONE 'Africa/Kampala')::date BETWEEN $2 AND $3`, school, start, end).Scan(&b.Income, &b.Expenses, &b.AddBacks)
	if err != nil {
		return b, fmt.Errorf("the year's income and expenses: %w", err)
	}
	rows, err := tx.Query(ctx, `SELECT p.class, p.opening_wdv_ugx, p.additions_ugx, c.rate_bp
		FROM school_wear_and_tear_pools p JOIN LATERAL (SELECT rate_bp FROM capital_allowance_classes c WHERE c.class = p.class AND c.effective_from <= $3
			ORDER BY effective_from DESC LIMIT 1) c ON true
		WHERE p.school_id = $1 AND p.fiscal_year = $2 ORDER BY p.class`, school, fy, start)
	if err != nil {
		return b, fmt.Errorf("wear and tear: %w", err)
	}
	b.Pools, err = pgx.CollectRows(rows, func(row pgx.CollectableRow) (Pool, error) {
		var p Pool
		err := row.Scan(&p.Class, &p.OpeningWDV, &p.Additions, &p.RateBP)
		p.Allowance = ofBP(p.OpeningWDV+p.Additions, p.RateBP)
		return p, err
	})
	if err != nil {
		return b, fmt.Errorf("wear and tear: %w", err)
	}
	for _, p := range b.Pools {
		b.WearAndTear += p.Allowance
	}
	b.LegalForm = p.LegalForm
	b.Surplus = b.Income - b.Expenses
	b.Chargeable = b.Surplus + b.AddBacks - b.WearAndTear
	switch {
	case p.LegalForm == "EXEMPT_ORGANISATION" && p.ExemptionExpiresOn != nil && *p.ExemptionExpiresOn >= end.Format(time.DateOnly):
		b.Exempt, b.Basis = true, "Exempt by URA's ruling "+p.ExemptionRulingRef+"; PAYE and NSSF still apply."
	case p.LegalForm == "SOLE_PROPRIETOR":
		b.Basis = "A sole proprietor's business income is taxed on the proprietor's individual return, at individual rates."
	case b.Chargeable <= 0:
		b.Basis = "A loss for the year; it carries forward against later years."
	default:
		b.Tax = ofBP(b.Chargeable, companyRateBP)
		b.Basis = "30% corporate income tax on chargeable income."
		first := b.Tax * provisionalPct / 100
		b.Instalments = []Instalment{
			{Due: time.Date(fy-1, time.December, 31, 0, 0, 0, 0, time.UTC).Format(time.DateOnly), Amount: first},
			{Due: end.Format(time.DateOnly), Amount: b.Tax - first},
		}
	}
	return b, nil
}

// ofBP is bp basis points of n, rounded half up.
func ofBP(n, bp int64) int64 { return (n*bp + 5_000) / 10_000 }

// taxBridge answers the bridge for ?fy=.
func (h *Handler) taxBridge(w http.ResponseWriter, r *http.Request) {
	school, ok := h.finance(w, r, finaccess.View)
	if !ok {
		return
	}
	fy, err := strconv.Atoi(r.URL.Query().Get("fy"))
	if err != nil || fy < fiscalYearMin || fy > fiscalYearMax {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Give fy, the year the July–June year ends.")
		return
	}
	var b Bridge
	err = pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) (err error) {
		b, err = schoolBridge(r.Context(), tx, school, fy)
		return err
	})
	switch {
	case errors.Is(err, errProfileUnverified):
		httpx.WriteError(w, http.StatusConflict, "profile_unverified", "The bridge needs the school's verified tax profile.")
	case err != nil:
		serverError(w, "tax bridge", err)
	default:
		httpx.WriteJSON(w, http.StatusOK, b)
	}
}
