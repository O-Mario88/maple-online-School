package schoolbooks

import (
	"context"
	"errors"
	"net/http"
	"regexp"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/finaccess"
	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/payroll"
)

// A school's tax profile and its payroll rules (Edwin's school payroll spec, sections 1 and 2; phase 29a). The Bursar
// records the profile and the Director or Head Teacher verifies it; payroll stays off until then. Pay is worked out
// by the PAYE bands, NSSF rates and Local Service Tax scale in force for the month.

type TaxProfile struct {
	LegalForm          string     `json:"legal_form"`
	TIN                string     `json:"tin"`
	NSSFEmployerCode   string     `json:"nssf_employer_code"`
	VATRegistered      bool       `json:"vat_registered"`
	ExemptionRulingRef string     `json:"exemption_ruling_ref"`
	ExemptionExpiresOn *string    `json:"exemption_expires_on"`
	LSTMonth           int        `json:"lst_month"`
	RecordedBy         string     `json:"recorded_by"`
	RecordedAt         time.Time  `json:"recorded_at"`
	VerifiedBy         *string    `json:"verified_by"`
	VerifiedAt         *time.Time `json:"verified_at"`
	Verified           bool       `json:"verified"`
}

var (
	legalForms = map[string]bool{"COMPANY": true, "SOLE_PROPRIETOR": true, "EXEMPT_ORGANISATION": true}
	tinPattern = regexp.MustCompile(`^[0-9]{10}$`)
)

const (
	maxEmployerCode = 30
	minEmployerCode = 3
	maxRulingRef    = 60
	lastMonth       = 12
)

func taxProfile(ctx context.Context, tx pgx.Tx, school int64) (TaxProfile, bool, error) {
	var p TaxProfile
	err := tx.QueryRow(ctx, `SELECT t.legal_form, t.tin, t.nssf_employer_code, t.vat_registered, t.exemption_ruling_ref,
			to_char(t.exemption_expires_on, 'YYYY-MM-DD'), t.lst_month, COALESCE(NULLIF(r.full_name, ''), r.email), t.recorded_at,
			COALESCE(NULLIF(v.full_name, ''), v.email), t.verified_at
		FROM institution_tax_profiles t JOIN accounts_user r ON r.id = t.recorded_by LEFT JOIN accounts_user v ON v.id = t.verified_by
		WHERE t.school_id = $1`, school).Scan(&p.LegalForm, &p.TIN, &p.NSSFEmployerCode, &p.VATRegistered, &p.ExemptionRulingRef,
		&p.ExemptionExpiresOn, &p.LSTMonth, &p.RecordedBy, &p.RecordedAt, &p.VerifiedBy, &p.VerifiedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return p, false, nil
	}
	p.Verified = p.VerifiedAt != nil
	return p, err == nil, err
}

func (h *Handler) readTaxProfile(w http.ResponseWriter, r *http.Request, school int64, status int) {
	var p TaxProfile
	var found bool
	err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) (err error) {
		p, found, err = taxProfile(r.Context(), tx, school)
		return err
	})
	switch {
	case err != nil:
		serverError(w, "tax profile", err)
	case !found:
		httpx.WriteError(w, http.StatusNotFound, "no_profile", "The school's tax profile hasn't been recorded yet.")
	default:
		httpx.WriteJSON(w, status, p)
	}
}

func (h *Handler) getTaxProfile(w http.ResponseWriter, r *http.Request) {
	if school, ok := h.finance(w, r, finaccess.View); ok {
		h.readTaxProfile(w, r, school, http.StatusOK)
	}
}

// putTaxProfile records the profile; any change waits for verification again.
func (h *Handler) putTaxProfile(w http.ResponseWriter, r *http.Request) {
	school, ok := h.finance(w, r, finaccess.Payroll)
	if !ok {
		return
	}
	var in TaxProfile
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Send the school's tax profile.")
		return
	}
	in.TIN, in.NSSFEmployerCode, in.ExemptionRulingRef = strings.TrimSpace(in.TIN), strings.TrimSpace(in.NSSFEmployerCode), strings.TrimSpace(in.ExemptionRulingRef)
	var expires *time.Time
	if in.ExemptionExpiresOn != nil && *in.ExemptionExpiresOn != "" {
		d, err := time.Parse(time.DateOnly, *in.ExemptionExpiresOn)
		if err != nil {
			httpx.WriteError(w, http.StatusBadRequest, "invalid", "Give the exemption's expiry as YYYY-MM-DD.")
			return
		}
		expires = &d
	}
	switch {
	case !legalForms[in.LegalForm]:
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "The legal form is COMPANY, SOLE_PROPRIETOR or EXEMPT_ORGANISATION.")
		return
	case !tinPattern.MatchString(in.TIN):
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "The school's URA TIN is 10 digits.")
		return
	case len(in.NSSFEmployerCode) < minEmployerCode || len(in.NSSFEmployerCode) > maxEmployerCode:
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Give the school's NSSF employer code.")
		return
	case in.LSTMonth < 0 || in.LSTMonth > lastMonth || len(in.ExemptionRulingRef) > maxRulingRef:
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "The Local Service Tax month is 0 (July to October) or 1 to 12.")
		return
	case in.LegalForm == "EXEMPT_ORGANISATION" && (in.ExemptionRulingRef == "" || expires == nil):
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "A 0% income tax needs URA's Sec. 2(bb)/21 ruling and its expiry; it never exempts PAYE or NSSF.")
		return
	}
	me := identity.UserFrom(r.Context()).ID
	err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		_, err := tx.Exec(r.Context(), `INSERT INTO institution_tax_profiles (school_id, legal_form, tin, nssf_employer_code, vat_registered,
				exemption_ruling_ref, exemption_expires_on, lst_month, recorded_by)
			VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
			ON CONFLICT (school_id) DO UPDATE SET legal_form = $2, tin = $3, nssf_employer_code = $4, vat_registered = $5,
				exemption_ruling_ref = $6, exemption_expires_on = $7, lst_month = $8, recorded_by = $9, recorded_at = now(),
				verified_by = NULL, verified_at = NULL`,
			school, in.LegalForm, in.TIN, in.NSSFEmployerCode, in.VATRegistered, in.ExemptionRulingRef, expires, in.LSTMonth, me)
		return err
	})
	if err != nil {
		serverError(w, "record the tax profile", err)
		return
	}
	h.record(r, school, "tax_profile_recorded", "tax_profile", school, in.TIN, nil, in)
	h.readTaxProfile(w, r, school, http.StatusOK)
}

// verifyTaxProfile has the Director or Head Teacher, not whoever recorded it, verify the profile.
func (h *Handler) verifyTaxProfile(w http.ResponseWriter, r *http.Request) {
	school, ok := h.finance(w, r, finaccess.Approve)
	if !ok {
		return
	}
	me := identity.UserFrom(r.Context()).ID
	var recorder int64
	err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		if err := tx.QueryRow(r.Context(), `SELECT recorded_by FROM institution_tax_profiles WHERE school_id = $1 FOR UPDATE`, school).Scan(&recorder); err != nil {
			return err
		}
		if recorder == me {
			return nil
		}
		_, err := tx.Exec(r.Context(), `UPDATE institution_tax_profiles SET verified_by = $2, verified_at = now() WHERE school_id = $1 AND verified_by IS NULL`, school, me)
		return err
	})
	switch {
	case errors.Is(err, pgx.ErrNoRows):
		httpx.WriteError(w, http.StatusNotFound, "no_profile", "The school's tax profile hasn't been recorded yet.")
		return
	case err != nil:
		serverError(w, "verify the tax profile", err)
		return
	case recorder == me:
		httpx.WriteError(w, http.StatusForbidden, "own_request", "Someone other than whoever recorded the profile verifies it.")
		return
	}
	h.record(r, school, "tax_profile_verified", "tax_profile", school, "", nil, nil)
	h.readTaxProfile(w, r, school, http.StatusOK)
}

// payrollPreview works out one month's pay for a gross (?gross_ugx=&month=YYYY-MM&residency=), once the profile is
// verified.
func (h *Handler) payrollPreview(w http.ResponseWriter, r *http.Request) {
	school, ok := h.finance(w, r, finaccess.Payroll)
	if !ok {
		return
	}
	q := r.URL.Query()
	gross, gerr := strconv.ParseInt(q.Get("gross_ugx"), 10, 64)
	month, merr := time.Parse("2006-01", q.Get("month"))
	residency := q.Get("residency")
	if gerr != nil || merr != nil || gross < 0 || !payroll.Residencies[residency] {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Give gross_ugx, month (YYYY-MM) and residency (RESIDENT or NON_RESIDENT).")
		return
	}
	var line payroll.Line
	err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		p, found, err := taxProfile(r.Context(), tx, school)
		if err != nil {
			return err
		}
		if !found || !p.Verified {
			return errProfileUnverified
		}
		rules, err := payroll.RulesOn(r.Context(), tx, month, residency)
		if err != nil {
			return err
		}
		line, err = payroll.Compute(payroll.Input{Gross: gross, LST: rules.LST.Instalment(gross, int(month.Month()), p.LSTMonth)}, rules.PAYE, rules.NSSF)
		return err
	})
	switch {
	case errors.Is(err, errProfileUnverified):
		httpx.WriteError(w, http.StatusConflict, "profile_unverified", "Payroll opens once the school's tax profile is recorded and verified.")
	case errors.Is(err, payroll.ErrNoSchedule):
		httpx.WriteError(w, http.StatusConflict, "no_schedule", "There is no PAYE schedule in force for that residency and month yet.")
	case err != nil:
		serverError(w, "payroll preview", err)
	default:
		httpx.WriteJSON(w, http.StatusOK, line)
	}
}

var errProfileUnverified = errors.New("the school's tax profile isn't verified")
