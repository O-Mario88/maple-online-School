package books

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/ledger"
)

// Tax & Compliance (Edwin's mockup; VAT registration decided 14 Dec 2026): a month's VAT sales with their eFRIS
// receipts and the withholding Maple deducted, the month's tax against the month before, six months of tax, the
// filing calendar from Maple's tax obligations, the VAT treatments, the compliance documents kept in the archive
// and what Maple's admins did here. Figures from before these records are brought forward (maple_brought_forward,
// page "tax": measures vat, wht, dst and other by month).

const (
	taxPath        = "/api/v1/command/tax/"
	taxPage        = "tax"
	taxTrendMonths = 6
	taxAuditRows   = 50
	taxDocuments   = 24
	taxMonthsShown = 24
	docVAT         = "vat-registration"
	docReturn      = "return-"
)

func (h *Handler) mountTax(r chi.Router) {
	r.Get(taxPath, h.tax)
	r.Post(taxPath+"vat-registration/", h.registerVAT)
	r.Post(taxPath+"vat-registration/verify/", h.verifyVAT)
	r.Post(taxPath+"vat/{month}/remit/", h.payVAT)
	r.Post(taxPath+"efris/sync/", h.syncEFRIS)
	r.Post(taxPath+"transactions/{reference}/efris/", h.resendEFRIS)
	r.Get(taxPath+"transactions/{reference}/documents/{kind}/", h.saleDocumentPDF)
	r.Get(taxPath+"documents/{id}/", h.taxDocument)
}

// TaxRow is one taxed line of the month: a VAT sale, or withholding Maple deducted from a payee.
type TaxRow struct {
	Reference    string  `json:"reference"`
	Invoice      string  `json:"invoice"`
	Date         string  `json:"date"`
	Customer     string  `json:"customer"`
	Kind         string  `json:"kind"`
	Type         string  `json:"type"`
	TaxType      string  `json:"tax_type"`
	Taxable      int64   `json:"taxable"`
	Tax          int64   `json:"tax"`
	Total        int64   `json:"total"`
	Method       string  `json:"method"`
	Notes        string  `json:"notes"`
	Status       string  `json:"status"`
	EFRISReceipt *string `json:"efris_receipt"`
	EFRISError   string  `json:"efris_error"`
	date         time.Time
}

type taxFigures struct {
	VAT   int64 `json:"vat"`
	WHT   int64 `json:"wht"`
	DST   int64 `json:"dst"`
	Other int64 `json:"other"`
	Total int64 `json:"total"`
}

type taxMonth struct {
	Month string `json:"month"`
	taxFigures
}

type vatRegistrationView struct {
	TIN           string     `json:"tin"`
	EffectiveFrom string     `json:"effective_from"`
	RecordedBy    string     `json:"recorded_by"`
	RecordedAt    time.Time  `json:"recorded_at"`
	Verified      bool       `json:"verified"`
	VerifiedBy    *string    `json:"verified_by"`
	VerifiedAt    *time.Time `json:"verified_at"`
}

type taxDocument struct {
	ID   string `json:"id"`
	Name string `json:"name"`
}

type taxExemption struct {
	Item string `json:"item"`
	Rule string `json:"rule"`
}

type efrisState struct {
	Connected bool       `json:"connected"`
	Waiting   int        `json:"waiting"`
	LastSync  *time.Time `json:"last_sync"`
}

// TaxPageData is the whole Tax & Compliance page for one month.
type TaxPageData struct {
	Today          string               `json:"today"`
	Month          string               `json:"month"`
	Months         []string             `json:"months"`
	Registration   *vatRegistrationView `json:"registration"`
	Totals         taxFigures           `json:"totals"`
	Previous       taxFigures           `json:"previous"`
	Trend          []taxMonth           `json:"trend"`
	Transactions   []TaxRow             `json:"transactions"`
	EFRIS          efrisState           `json:"efris"`
	Obligations    []TaxObligation      `json:"obligations"`
	PendingFilings int                  `json:"pending_filings"`
	Compliant      bool                 `json:"compliant"`
	Exemptions     []taxExemption       `json:"exemptions"`
	Documents      []taxDocument        `json:"documents"`
	Audit          []auditLine          `json:"audit"`
}

// taxMonthParam reads ?month=YYYY-MM; given is false when none was asked for.
func taxMonthParam(r *http.Request) (month time.Time, given, ok bool) {
	raw := r.URL.Query().Get("month")
	if raw == "" {
		return time.Time{}, false, true
	}
	m, err := time.Parse("2006-01", raw)
	return m, true, err == nil
}

// newestTaxedMonth is the newest month up to today whose sales hold VAT, else today's month: the page opens there.
func newestTaxedMonth(ctx context.Context, tx pgx.Tx, today time.Time) (time.Time, error) {
	var newest *time.Time
	err := tx.QueryRow(ctx, `SELECT max(e.entry_date) FROM journal_lines l JOIN journal_entries e ON e.id = l.entry_id
		WHERE l.account_code = $1 AND l.credit_minor > 0 AND e.entry_date <= $2 AND NOT starts_with(e.idempotency_key, 'vat:remit:')`,
		ledger.VATOutput, today).Scan(&newest)
	if err != nil {
		return time.Time{}, fmt.Errorf("the newest month with VAT: %w", err)
	}
	day := today
	if newest != nil {
		day = *newest
	}
	return time.Date(day.Year(), day.Month(), 1, 0, 0, 0, 0, time.UTC), nil
}

func (h *Handler) tax(w http.ResponseWriter, r *http.Request) {
	today := h.today()
	month, given, ok := taxMonthParam(r)
	if !ok {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Name the month like 2026-10.")
		return
	}
	var page TaxPageData
	err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		if !given {
			var err error
			if month, err = newestTaxedMonth(r.Context(), tx, today); err != nil {
				return err
			}
		}
		var err error
		page, err = h.taxPageFor(r.Context(), tx, today, month)
		return err
	})
	if err != nil {
		fail(w, "the tax page", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, page)
}

func (h *Handler) taxPageFor(ctx context.Context, tx pgx.Tx, today, month time.Time) (TaxPageData, error) {
	p := TaxPageData{Today: today.Format(time.DateOnly), Month: month.Format("2006-01"), EFRIS: efrisState{Connected: h.efris != nil}}
	if err := bringUpToDate(ctx, tx, today); err != nil {
		return p, err
	}
	if err := ensureReceipts(ctx, tx, month); err != nil {
		return p, err
	}
	forward, err := broughtForward(ctx, tx, taxPage)
	if err != nil {
		return p, err
	}
	if p.Registration, err = registrationView(ctx, tx); err != nil {
		return p, err
	}
	if p.Totals, err = figuresFor(ctx, tx, month, forward); err != nil {
		return p, err
	}
	if p.Previous, err = figuresFor(ctx, tx, month.AddDate(0, -1, 0), forward); err != nil {
		return p, err
	}
	for i := taxTrendMonths - 1; i >= 0; i-- {
		m := month.AddDate(0, -i, 0)
		f, err := figuresFor(ctx, tx, m, forward)
		if err != nil {
			return p, err
		}
		p.Trend = append(p.Trend, taxMonth{Month: m.Format("2006-01"), taxFigures: f})
	}
	if p.Transactions, err = monthRows(ctx, tx, month); err != nil {
		return p, err
	}
	if err := efrisOf(ctx, tx, month, &p.EFRIS); err != nil {
		return p, err
	}
	if p.Obligations, err = obligationsWhere(ctx, tx, today, `WHERE o.status <> $2 OR o.verified_at >= $1::date - $3::int
		ORDER BY o.status = $2, o.effective_due, o.id`, ledger.StatusVerified, verifiedShownDays); err != nil {
		return p, err
	}
	p.PendingFilings, p.Compliant = filingsDue(p.Obligations, today)
	if p.Exemptions, err = exemptionsOf(ctx, tx); err != nil {
		return p, err
	}
	if p.Documents, err = documentsOf(ctx, tx, p.Registration != nil); err != nil {
		return p, err
	}
	if p.Audit, err = taxAuditOf(ctx, tx); err != nil {
		return p, err
	}
	p.Months = monthsShown(today, month, p.Registration, forward)
	return p, nil
}

// figuresFor is a month's tax: its net output VAT and the withholding deducted, with what is brought forward.
func figuresFor(ctx context.Context, tx pgx.Tx, month time.Time, forward forwardOf) (taxFigures, error) {
	period := month.Format("2006-01")
	vat, err := ledger.VATForMonth(ctx, tx, month)
	if err != nil {
		return taxFigures{}, err
	}
	var wht int64
	if err := tx.QueryRow(ctx, `SELECT COALESCE(sum(wht_ugx), 0)::bigint FROM wht_ledgers WHERE tax_month = $1`, month).Scan(&wht); err != nil {
		return taxFigures{}, fmt.Errorf("the month's withholding: %w", err)
	}
	f := taxFigures{VAT: vat + forward.get("vat", period), WHT: wht + forward.get("wht", period), DST: forward.get("dst", period), Other: forward.get("other", period)}
	f.Total = f.VAT + f.WHT + f.DST + f.Other
	return f, nil
}

func registrationView(ctx context.Context, tx pgx.Tx) (*vatRegistrationView, error) {
	var v vatRegistrationView
	err := tx.QueryRow(ctx, `SELECT g.tin, to_char(g.effective_from, 'YYYY-MM-DD'), COALESCE(NULLIF(rb.full_name, ''), rb.email, ''), g.recorded_at,
			g.verified_at IS NOT NULL, COALESCE(NULLIF(vb.full_name, ''), vb.email), g.verified_at
		FROM maple_vat_registration g JOIN accounts_user rb ON rb.id = g.recorded_by LEFT JOIN accounts_user vb ON vb.id = g.verified_by`).
		Scan(&v.TIN, &v.EffectiveFrom, &v.RecordedBy, &v.RecordedAt, &v.Verified, &v.VerifiedBy, &v.VerifiedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("the VAT registration: %w", err)
	}
	return &v, nil
}

// filingsDue counts the returns whose alerts have started and are not yet filed, and says whether none is overdue.
func filingsDue(list []TaxObligation, today time.Time) (int, bool) {
	pending, compliant := 0, true
	day := today.Format(time.DateOnly)
	for _, o := range list {
		if o.Status == ledger.StatusVerified {
			continue
		}
		if o.FiledAt == nil && o.AlertStart <= day {
			pending++
		}
		if o.EffectiveDue < day && o.Status != "AWAITING_VERIFICATION" {
			compliant = false
		}
	}
	return pending, compliant
}

func efrisOf(ctx context.Context, tx pgx.Tx, month time.Time, e *efrisState) error {
	err := tx.QueryRow(ctx, `SELECT count(*) FILTER (WHERE r.status <> $3), max(r.submitted_at)
		FROM maple_efris_receipts r JOIN journal_entries e ON e.idempotency_key = r.entry_key
		WHERE e.entry_date >= $1 AND e.entry_date < $2`, month, month.AddDate(0, 1, 0), receiptDone).Scan(&e.Waiting, &e.LastSync)
	if err != nil {
		return fmt.Errorf("the month's eFRIS receipts: %w", err)
	}
	return nil
}

func exemptionsOf(ctx context.Context, tx pgx.Tx) ([]taxExemption, error) {
	rows, err := tx.Query(ctx, `SELECT item, rule FROM maple_tax_exemptions ORDER BY position, item`)
	if err != nil {
		return nil, fmt.Errorf("the VAT treatments: %w", err)
	}
	return pgx.CollectRows(rows, func(r pgx.CollectableRow) (x taxExemption, err error) {
		err = r.Scan(&x.Item, &x.Rule)
		return
	})
}

func taxAuditOf(ctx context.Context, tx pgx.Tx) ([]auditLine, error) {
	rows, err := tx.Query(ctx, `SELECT a.at, COALESCE(NULLIF(u.full_name, ''), u.email, 'Maple'), a.line
		FROM maple_tax_audit a LEFT JOIN accounts_user u ON u.id = a.user_id ORDER BY a.at DESC, a.id DESC LIMIT $1`, taxAuditRows)
	if err != nil {
		return nil, fmt.Errorf("the tax audit trail: %w", err)
	}
	return pgx.CollectRows(rows, func(r pgx.CollectableRow) (a auditLine, err error) {
		err = r.Scan(&a.At, &a.By, &a.Line)
		return
	})
}

func taxNote(ctx context.Context, tx pgx.Tx, by int64, line string) error {
	if _, err := tx.Exec(ctx, `INSERT INTO maple_tax_audit (user_id, line) VALUES ($1, $2)`, by, clip(line, 300)); err != nil {
		return fmt.Errorf("note it on the tax audit trail: %w", err)
	}
	return nil
}

// monthsShown is the months the page can be read for, newest first: from the earliest of the registration and the
// figures brought forward, to the later of today and the month asked for.
func monthsShown(today, month time.Time, reg *vatRegistrationView, forward forwardOf) []string {
	last := time.Date(today.Year(), today.Month(), 1, 0, 0, 0, 0, time.UTC)
	if month.After(last) {
		last = month
	}
	first := month
	if reg != nil {
		if from, err := time.Parse(time.DateOnly, reg.EffectiveFrom); err == nil {
			first = earlierMonth(first, time.Date(from.Year(), from.Month(), 1, 0, 0, 0, 0, time.UTC))
		}
	}
	for key := range forward {
		if m, err := time.Parse("2006-01", key[1]); err == nil {
			first = earlierMonth(first, m)
		}
	}
	var out []string
	for m := last; !m.Before(first) && len(out) < taxMonthsShown; m = m.AddDate(0, -1, 0) {
		out = append(out, m.Format("2006-01"))
	}
	return out
}

func earlierMonth(a, b time.Time) time.Time {
	if b.Before(a) {
		return b
	}
	return a
}
