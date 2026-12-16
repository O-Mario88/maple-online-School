package books

import (
	"errors"
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/ledger"
)

// Maple's corporate tax (Edwin's audit spec, 12 Dec 2026, section 3 Tier 2; phase 27j): the fiscal year's provision
// so far with its book-to-tax bridge, the month 6 and month 11 provisional audits, and the instalments paid to URA,
// which Maple's admins record under their PRNs (Dr 2310, Cr 1008).

const corporateTaxPath = "/api/v1/command/corporate-tax/"

func (h *Handler) mountCorporateTax(r chi.Router) {
	r.Get(corporateTaxPath, h.corporateTax)
	r.Post(corporateTaxPath+"instalments/", h.payCorporateTax)
	r.Post(corporateTaxPath+"holiday/", h.recordTaxHoliday)
	r.Post(corporateTaxPath+"holiday/verify/", h.verifyTaxHoliday)
}

// recordTaxHoliday records URA's written confirmation of a fiscal year's tax holiday; it counts once verified.
func (h *Handler) recordTaxHoliday(w http.ResponseWriter, r *http.Request) {
	var in ledger.TaxHoliday
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", ledger.ErrTaxHoliday.Error())
		return
	}
	in.RecordedBy, in.VerifiedBy, in.VerifiedAt = identity.UserFrom(r.Context()).ID, nil, nil
	var out *ledger.TaxHoliday
	err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		if err := ledger.RecordTaxHoliday(r.Context(), tx, in); err != nil {
			return err
		}
		var err error
		out, err = ledger.TaxHolidayOf(r.Context(), tx, in.FiscalYear)
		return err
	})
	switch {
	case errors.Is(err, ledger.ErrTaxHoliday):
		httpx.WriteError(w, http.StatusBadRequest, "invalid", err.Error())
	case errors.Is(err, ledger.ErrTaxHolidayRecorded):
		httpx.WriteError(w, http.StatusConflict, "duplicate", err.Error())
	case errors.Is(err, ledger.ErrTaxHolidayLocked):
		httpx.WriteError(w, http.StatusConflict, "year_locked", err.Error())
	case err != nil:
		fail(w, "record a tax holiday", err)
	default:
		httpx.WriteJSON(w, http.StatusCreated, map[string]any{"holiday": out})
	}
}

// verifyTaxHoliday is a second admin's check of the letter, which takes the year's tax to 0% from the next provision.
func (h *Handler) verifyTaxHoliday(w http.ResponseWriter, r *http.Request) {
	var in struct {
		FiscalYear string `json:"fiscal_year"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Name the fiscal year like FY2026-27.")
		return
	}
	var out *ledger.TaxHoliday
	err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		if err := ledger.VerifyTaxHoliday(r.Context(), tx, in.FiscalYear, identity.UserFrom(r.Context()).ID); err != nil {
			return err
		}
		var err error
		out, err = ledger.TaxHolidayOf(r.Context(), tx, in.FiscalYear)
		return err
	})
	switch {
	case errors.Is(err, ledger.ErrTaxHolidayNone):
		httpx.WriteError(w, http.StatusNotFound, "not_found", err.Error())
	case errors.Is(err, ledger.ErrTaxHolidayOwn):
		httpx.WriteError(w, http.StatusConflict, "own_request", err.Error())
	case errors.Is(err, ledger.ErrTaxHolidayVerified):
		httpx.WriteError(w, http.StatusConflict, "duplicate", err.Error())
	case err != nil:
		fail(w, "verify a tax holiday", err)
	default:
		httpx.WriteJSON(w, http.StatusOK, map[string]any{"holiday": out})
	}
}

// corporateTax answers a fiscal year's corporate tax (?fy=FY2026-27; today's year by default).
func (h *Handler) corporateTax(w http.ResponseWriter, r *http.Request) {
	today := h.today()
	fy := r.URL.Query().Get("fy")
	if fy == "" {
		fy = ledger.FiscalYear(today)
	}
	start, ok := ledger.FiscalYearStart(fy)
	if !ok {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Name the fiscal year like FY2026-27.")
		return
	}
	// The year so far: through this month, or the year's last month once it has ended.
	month := start.AddDate(1, -1, 0)
	if today.Before(month) {
		month = time.Date(today.Year(), today.Month(), 1, 0, 0, 0, 0, time.UTC)
	}
	// A year not yet begun is shown from its first month, never from the current year's.
	if month.Before(start) {
		month = start
	}
	var out struct {
		FiscalYear string                       `json:"fiscal_year"`
		Provision  ledger.TaxProvision          `json:"provision"`
		Audits     []ledger.ProvisionalAudit    `json:"audits"`
		Payments   []ledger.CorporateTaxPayment `json:"payments"`
		PaidUGX    int64                        `json:"paid_ugx"`
		// Deferred is the deferred tax provided at the year's end, once it has been.
		Deferred *ledger.DeferredTaxPosition `json:"deferred"`
		// Holiday is URA's tax holiday letter for the year, when one is recorded; it counts once verified.
		Holiday *ledger.TaxHoliday `json:"holiday"`
	}
	out.FiscalYear = fy
	err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		var err error
		if out.Provision, err = ledger.CorporateTaxYTD(r.Context(), tx, month, ""); err != nil {
			return err
		}
		if out.Audits, err = ledger.ProvisionalAudits(r.Context(), tx, fy); err != nil {
			return err
		}
		if out.Deferred, err = ledger.DeferredTaxOf(r.Context(), tx, fy); err != nil {
			return err
		}
		if out.Holiday, err = ledger.TaxHolidayOf(r.Context(), tx, fy); err != nil {
			return err
		}
		out.Payments, err = ledger.CorporateTaxPayments(r.Context(), tx, fy)
		return err
	})
	if err != nil {
		fail(w, "corporate tax", err)
		return
	}
	for _, p := range out.Payments {
		out.PaidUGX += p.Amount
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}

// payCorporateTax records an instalment paid to URA from the tax reserve bank.
func (h *Handler) payCorporateTax(w http.ResponseWriter, r *http.Request) {
	var in struct {
		FiscalYear string `json:"fiscal_year"`
		Instalment int    `json:"instalment"`
		PRN        string `json:"prn"`
		PaidOn     string `json:"paid_on"`
		Amount     int64  `json:"amount_ugx"`
	}
	err := httpx.DecodeJSON(r, &in)
	paid, perr := time.Parse(time.DateOnly, in.PaidOn)
	if err != nil || perr != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", ledger.ErrCITInstalment.Error())
		return
	}
	var out ledger.CorporateTaxPayment
	err = pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		var err error
		out, err = ledger.PayCorporateTax(r.Context(), tx, in.FiscalYear, in.Instalment, in.PRN, paid, in.Amount, identity.UserFrom(r.Context()).ID)
		return err
	})
	switch {
	case errors.Is(err, ledger.ErrCITInstalment):
		httpx.WriteError(w, http.StatusBadRequest, "invalid", err.Error())
	case errors.Is(err, ledger.ErrCITPaid):
		httpx.WriteError(w, http.StatusConflict, "duplicate", "That instalment is already recorded.")
	case err != nil:
		fail(w, "pay corporate tax", err)
	default:
		httpx.WriteJSON(w, http.StatusCreated, map[string]any{"payment": out})
	}
}
