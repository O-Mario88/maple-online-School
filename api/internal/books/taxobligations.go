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

// Maple's tax obligations (Edwin's tax alerts spec, 12 Dec 2026; phase 28a): every statutory deadline 90 days ahead,
// its liability and payment from the ledger, the filed return with its receipt (kept in the write-once archive), and
// a second admin's verification, which closes it for good. Roles own obligations, not people; the gazetted holidays
// (Idd, election days) move deadlines alongside the fixed ones.

const (
	obligationsPath     = "/api/v1/command/tax-obligations/"
	complianceRolesPath = "/api/v1/command/compliance-roles/"
	holidaysPath        = "/api/v1/command/public-holidays/"
	verifiedShownDays   = 90
	maxFilingReference  = 60
	maxHolidayName      = 120
)

// WithClock sets the handler's clock, for tests of dates far from today.
func WithClock(now func() time.Time) Option { return func(h *Handler) { h.now = now } }

type TaxObligation struct {
	ID              int64      `json:"id"`
	ObligationType  string     `json:"obligation_type"`
	Period          string     `json:"period"`
	StatutoryDue    string     `json:"statutory_due"`
	EffectiveDue    string     `json:"effective_due"`
	AlertStart      string     `json:"alert_start"`
	DaysRemaining   int        `json:"days_remaining"`
	Roles           []string   `json:"roles"`
	LiabilityUGX    int64      `json:"liability_ugx"`
	FiledAmountUGX  *int64     `json:"filed_amount_ugx"`
	NilReturn       bool       `json:"nil_return"`
	FilingReference string     `json:"filing_reference"`
	ReceiptSHA256   string     `json:"receipt_sha256"`
	FiledAt         *time.Time `json:"filed_at"`
	URAPRN          string     `json:"ura_prn"`
	AmountPaidUGX   int64      `json:"amount_paid_ugx"`
	PaidAt          *string    `json:"paid_at"`
	CompletedBy     *string    `json:"completed_by"`
	VerifiedBy      *string    `json:"verified_by"`
	VerifiedAt      *time.Time `json:"verified_at"`
	Status          string     `json:"status"`
}

func (h *Handler) mountTaxObligations(r chi.Router) {
	r.Get(obligationsPath, h.taxObligations)
	r.Post(obligationsPath+"{id}/filing/", h.fileObligation)
	r.Post(obligationsPath+"{id}/verify/", h.verifyObligation)
	r.Get(complianceRolesPath, h.complianceRoles)
	r.Post(complianceRolesPath, h.addComplianceRole)
	r.Post(complianceRolesPath+"{id}/end/", h.endComplianceRole)
	r.Get(holidaysPath, h.publicHolidays)
	r.Post(holidaysPath, h.addPublicHoliday)
}

const obligationSQL = `SELECT o.id, o.obligation_type, o.period, to_char(o.statutory_due, 'YYYY-MM-DD'), to_char(o.effective_due, 'YYYY-MM-DD'),
		to_char(o.alert_start, 'YYYY-MM-DD'), o.effective_due - $1::date, o.roles, o.liability_ugx, o.filed_amount_ugx, o.nil_return,
		o.filing_reference, o.receipt_sha256, o.filed_at, o.ura_prn, o.amount_paid_ugx, to_char(o.paid_at, 'YYYY-MM-DD'),
		COALESCE(NULLIF(c.full_name, ''), c.email), COALESCE(NULLIF(v.full_name, ''), v.email), o.verified_at, o.status
	FROM tax_obligations o LEFT JOIN accounts_user c ON c.id = o.completed_by LEFT JOIN accounts_user v ON v.id = o.verified_by`

func obligationsWhere(ctx context.Context, tx pgx.Tx, today time.Time, where string, args ...any) ([]TaxObligation, error) {
	rows, err := tx.Query(ctx, obligationSQL+" "+where, append([]any{today}, args...)...)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, func(r pgx.CollectableRow) (o TaxObligation, err error) {
		err = r.Scan(&o.ID, &o.ObligationType, &o.Period, &o.StatutoryDue, &o.EffectiveDue, &o.AlertStart, &o.DaysRemaining, &o.Roles,
			&o.LiabilityUGX, &o.FiledAmountUGX, &o.NilReturn, &o.FilingReference, &o.ReceiptSHA256, &o.FiledAt, &o.URAPRN, &o.AmountPaidUGX,
			&o.PaidAt, &o.CompletedBy, &o.VerifiedBy, &o.VerifiedAt, &o.Status)
		return
	})
}

func obligation(ctx context.Context, tx pgx.Tx, today time.Time, id int64) (TaxObligation, error) {
	list, err := obligationsWhere(ctx, tx, today, "WHERE o.id = $2", id)
	if err != nil {
		return TaxObligation{}, err
	}
	if len(list) == 0 {
		return TaxObligation{}, refused{http.StatusNotFound, "not_found", "There is no such obligation."}
	}
	return list[0], nil
}

// bringUpToDate makes the obligations due in the next 90 days and reads the open ones from the ledger.
func bringUpToDate(ctx context.Context, tx pgx.Tx, today time.Time) error {
	if _, err := ledger.ScheduleObligations(ctx, tx, today); err != nil {
		return err
	}
	return ledger.RefreshObligations(ctx, tx, today)
}

// taxObligations lists the open obligations, soonest first, and those verified in the last 90 days.
func (h *Handler) taxObligations(w http.ResponseWriter, r *http.Request) {
	today := h.today()
	var out []TaxObligation
	err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) (err error) {
		if err = bringUpToDate(r.Context(), tx, today); err != nil {
			return err
		}
		out, err = obligationsWhere(r.Context(), tx, today, `WHERE o.status <> $2 OR o.verified_at >= $1::date - $3::int
			ORDER BY o.status = $2, o.effective_due, o.id`, ledger.StatusVerified, verifiedShownDays)
		return err
	})
	if err != nil {
		fail(w, "list the tax obligations", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"today": today.Format(time.DateOnly), "obligations": out})
}

// lockObligation brings the obligations up to date and locks the one in the path, refusing one already verified.
func (h *Handler) lockObligation(ctx context.Context, tx pgx.Tx, r *http.Request) (TaxObligation, int64, error) {
	id, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	if err != nil || id <= 0 {
		return TaxObligation{}, 0, refused{http.StatusNotFound, "not_found", "There is no such obligation."}
	}
	if err := bringUpToDate(ctx, tx, h.today()); err != nil {
		return TaxObligation{}, 0, err
	}
	var completedBy *int64
	if err := tx.QueryRow(ctx, `SELECT completed_by FROM tax_obligations WHERE id = $1 FOR UPDATE`, id).Scan(&completedBy); errors.Is(err, pgx.ErrNoRows) {
		return TaxObligation{}, 0, refused{http.StatusNotFound, "not_found", "There is no such obligation."}
	} else if err != nil {
		return TaxObligation{}, 0, err
	}
	o, err := obligation(ctx, tx, h.today(), id)
	if err == nil && o.Status == ledger.StatusVerified {
		err = conflict("decided", "That obligation is verified and closed.")
	}
	var by int64
	if completedBy != nil {
		by = *completedBy
	}
	return o, by, err
}

// fileObligation records the filed return: its reference, the amount filed (the ledger's liability), a nil return
// when nothing is owed, and URA's acknowledgement as a PDF, kept in the archive.
func (h *Handler) fileObligation(w http.ResponseWriter, r *http.Request) {
	if h.archive == nil {
		httpx.WriteError(w, http.StatusServiceUnavailable, "archive_unavailable", "The archive isn't set up on this server.")
		return
	}
	r.Body = http.MaxBytesReader(w, r.Body, maxReportBytes+formOverhead)
	if err := r.ParseMultipartForm(maxReportBytes); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Send the filing reference, the amount filed and URA's acknowledgement as a PDF.")
		return
	}
	reference := strings.TrimSpace(r.FormValue("filing_reference"))
	filed, err := strconv.ParseInt(r.FormValue("filed_amount_ugx"), 10, 64)
	nilReturn := r.FormValue("nil_return") == "true"
	receipt, _, perr := formPDF(r)
	if reference == "" || len(reference) > maxFilingReference || err != nil || filed < 0 || perr != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Send the filing reference, the amount filed and URA's acknowledgement as a PDF.")
		return
	}
	me := identity.UserFrom(r.Context()).ID
	var out TaxObligation
	err = pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		o, _, err := h.lockObligation(r.Context(), tx, r)
		switch {
		case err != nil:
			return err
		case filed != o.LiabilityUGX:
			return conflict("amount_mismatch", "The amount filed must equal the ledger's liability, UGX "+strconv.FormatInt(o.LiabilityUGX, 10)+".")
		case nilReturn && o.LiabilityUGX != 0:
			return conflict("not_nil", "A nil return is for a period with nothing owed.")
		}
		digest := sha256Hex(receipt)
		uri, err := h.archive.Put(r.Context(), "tax/"+o.Period+"/"+strings.ToLower(o.ObligationType)+"-"+digest[:12]+".pdf", receipt)
		if err != nil {
			return err
		}
		if _, err := tx.Exec(r.Context(), `UPDATE tax_obligations SET filing_reference = $2, filed_amount_ugx = $3, nil_return = $4, receipt_uri = $5,
			receipt_sha256 = $6, filed_at = now(), completed_by = $7, completed_at = now() WHERE id = $1`, o.ID, reference, filed, nilReturn, uri, digest, me); err != nil {
			return err
		}
		if err := ledger.RefreshObligations(r.Context(), tx, h.today()); err != nil {
			return err
		}
		out, err = obligation(r.Context(), tx, h.today(), o.ID)
		return err
	})
	if err != nil {
		fail(w, "record the filed return", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}

// verifyObligation has a second admin close an obligation that is filed and paid.
func (h *Handler) verifyObligation(w http.ResponseWriter, r *http.Request) {
	me := identity.UserFrom(r.Context()).ID
	var out TaxObligation
	err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		o, completedBy, err := h.lockObligation(r.Context(), tx, r)
		switch {
		case err != nil:
			return err
		case o.Status != "AWAITING_VERIFICATION":
			return conflict("not_ready", "Verify an obligation once its return is filed and its tax paid in full.")
		case completedBy == me:
			return refused{http.StatusForbidden, "own_request", "A second admin verifies the filing; you submitted it."}
		}
		if _, err := tx.Exec(r.Context(), `UPDATE tax_obligations SET status = $2, verified_by = $3, verified_at = now() WHERE id = $1`,
			o.ID, ledger.StatusVerified, me); err != nil {
			return err
		}
		out, err = obligation(r.Context(), tx, h.today(), o.ID)
		return err
	})
	if err != nil {
		fail(w, "verify the obligation", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}
