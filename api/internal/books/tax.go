// Maple Command › Finance › Tax & Compliance:
// GET /api/v1/command/tax/, POST .../transactions/{id}/efris/, POST .../filings/{id}/file/,
// POST .../efris/sync/. Tracks Uganda VAT/WHT/DST transactions, URA eFRIS fiscal receipts,
// filing calendar deadlines, exemptions schedule and compliance audit trail in PostgreSQL.
package books

import (
	"context"
	"fmt"
	"log/slog"
	"net/http"
	"strings"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
)

const taxPath = "/api/v1/command/tax/"

type TaxTxnDTO struct {
	N            int     `json:"n"`
	ID           string  `json:"id"`
	Date         string  `json:"date"`
	Invoice      string  `json:"invoice"`
	Customer     string  `json:"customer"`
	Kind         string  `json:"kind"`
	Type         string  `json:"type"`
	Taxable      int64   `json:"taxable"`
	TaxType      string  `json:"tax_type"`
	Method       string  `json:"method"`
	Notes        string  `json:"notes"`
	Efris        string  `json:"efris"`
	EfrisReceipt *string `json:"efris_receipt,omitempty"`
}

type TaxFilingDTO struct {
	ID      string `json:"id"`
	Title   string `json:"title"`
	Due     string `json:"due"`
	Done    bool   `json:"done"`
	FiledOn string `json:"filed_on,omitempty"`
}

type TaxTrendDTO struct {
	Labels []string  `json:"labels"`
	Vat    []float64 `json:"vat"`
	Wht    []float64 `json:"wht"`
	Other  []float64 `json:"other"`
}

type OctoberTaxDTO struct {
	VAT   int64 `json:"vat"`
	WHT   int64 `json:"wht"`
	DST   int64 `json:"dst"`
	Other int64 `json:"other"`
}

type TaxDeltasDTO struct {
	TotalPct   int64 `json:"total_pct"`
	VatPct     int64 `json:"vat_pct"`
	WhtPct     int64 `json:"wht_pct"`
	PendingPct int64 `json:"pending_pct"`
}

type TaxExemptionDTO struct {
	Item string `json:"item"`
	Rule string `json:"rule"`
}

type TaxPage struct {
	Today      string            `json:"today"`
	TaxTxns    []TaxTxnDTO       `json:"tax_txns"`
	Filings    []TaxFilingDTO    `json:"filings"`
	TaxTrend   TaxTrendDTO       `json:"tax_trend"`
	OctoberTax OctoberTaxDTO     `json:"october_tax"`
	Deltas     TaxDeltasDTO      `json:"deltas"`
	Exemptions []TaxExemptionDTO `json:"exemptions"`
	TaxAudit   []string          `json:"tax_audit"`
	TaxTabs    []string          `json:"tax_tabs"`
	Ranges     []string          `json:"ranges"`
}

func (h *Handler) loadTax(ctx context.Context) (TaxPage, error) {
	page := TaxPage{
		Today:   "2026-10-26",
		TaxTxns: []TaxTxnDTO{},
		Filings: []TaxFilingDTO{},
		TaxTrend: TaxTrendDTO{
			Labels: []string{},
			Vat:    []float64{},
			Wht:    []float64{},
			Other:  []float64{},
		},
		Deltas:     TaxDeltasDTO{TotalPct: 28, VatPct: 32, WhtPct: 12, PendingPct: 50},
		Exemptions: []TaxExemptionDTO{},
		TaxAudit:   []string{},
		TaxTabs: []string{
			"Transactions",
			"Tax Filings",
			"eFRIS",
			"Withholding Tax",
			"Exemptions & Zero-Rated",
			"Compliance Documents",
			"Audit Trail",
		},
		Ranges: []string{
			"Oct 1 – Oct 31, 2026",
			"Sep 1 – Sep 30, 2026",
			"Last 90 Days",
			"Year to Date (2026)",
		},
	}

	tRows, err := h.pool.Query(ctx, `
		SELECT txn_no, ref_id, txn_date, invoice_no, customer, kind, txn_type, taxable, tax_type, method, notes, efris_status, efris_receipt
		FROM maple_tax_transactions
		ORDER BY txn_no ASC`)
	if err != nil {
		return page, fmt.Errorf("load tax transactions: %w", err)
	}
	defer tRows.Close()
	for tRows.Next() {
		var t TaxTxnDTO
		if err := tRows.Scan(&t.N, &t.ID, &t.Date, &t.Invoice, &t.Customer, &t.Kind, &t.Type, &t.Taxable, &t.TaxType, &t.Method, &t.Notes, &t.Efris, &t.EfrisReceipt); err != nil {
			return page, fmt.Errorf("scan tax transaction: %w", err)
		}
		page.TaxTxns = append(page.TaxTxns, t)
	}
	if err := tRows.Err(); err != nil {
		return page, err
	}

	fRows, err := h.pool.Query(ctx, `
		SELECT filing_id, title, due_date, done, filed_on
		FROM maple_tax_filings
		ORDER BY sort_order ASC, id ASC`)
	if err != nil {
		return page, fmt.Errorf("load tax filings: %w", err)
	}
	defer fRows.Close()
	for fRows.Next() {
		var f TaxFilingDTO
		if err := fRows.Scan(&f.ID, &f.Title, &f.Due, &f.Done, &f.FiledOn); err != nil {
			return page, fmt.Errorf("scan tax filing: %w", err)
		}
		page.Filings = append(page.Filings, f)
	}
	if err := fRows.Err(); err != nil {
		return page, err
	}

	trRows, err := h.pool.Query(ctx, `
		SELECT label, vat_millions, wht_millions, other_millions
		FROM maple_tax_trend
		ORDER BY month_order ASC`)
	if err != nil {
		return page, fmt.Errorf("load tax trend: %w", err)
	}
	defer trRows.Close()
	for trRows.Next() {
		var lbl string
		var vat, wht, other float64
		if err := trRows.Scan(&lbl, &vat, &wht, &other); err != nil {
			return page, fmt.Errorf("scan tax trend: %w", err)
		}
		page.TaxTrend.Labels = append(page.TaxTrend.Labels, lbl)
		page.TaxTrend.Vat = append(page.TaxTrend.Vat, vat)
		page.TaxTrend.Wht = append(page.TaxTrend.Wht, wht)
		page.TaxTrend.Other = append(page.TaxTrend.Other, other)
	}
	if err := trRows.Err(); err != nil {
		return page, err
	}

	exRows, err := h.pool.Query(ctx, `
		SELECT item, rule FROM maple_tax_exemptions
		ORDER BY sort_order ASC, id ASC`)
	if err != nil {
		return page, fmt.Errorf("load tax exemptions: %w", err)
	}
	defer exRows.Close()
	for exRows.Next() {
		var ex TaxExemptionDTO
		if err := exRows.Scan(&ex.Item, &ex.Rule); err != nil {
			return page, fmt.Errorf("scan tax exemption: %w", err)
		}
		page.Exemptions = append(page.Exemptions, ex)
	}
	if err := exRows.Err(); err != nil {
		return page, err
	}

	aRows, err := h.pool.Query(ctx, `
		SELECT entry FROM maple_tax_audit
		ORDER BY created_at DESC, id DESC
		LIMIT 50`)
	if err != nil {
		return page, fmt.Errorf("load tax audit: %w", err)
	}
	defer aRows.Close()
	for aRows.Next() {
		var entry string
		if err := aRows.Scan(&entry); err != nil {
			return page, fmt.Errorf("scan tax audit: %w", err)
		}
		page.TaxAudit = append(page.TaxAudit, entry)
	}
	if err := aRows.Err(); err != nil {
		return page, err
	}

	bfRows, err := h.pool.Query(ctx, `
		SELECT measure, amount FROM maple_brought_forward
		WHERE page = 'tax' AND period = 'all'`)
	if err != nil {
		return page, fmt.Errorf("load tax brought forward: %w", err)
	}
	defer bfRows.Close()
	for bfRows.Next() {
		var measure string
		var amt int64
		if err := bfRows.Scan(&measure, &amt); err != nil {
			return page, fmt.Errorf("scan tax brought forward: %w", err)
		}
		switch measure {
		case "oct_vat":
			page.OctoberTax.VAT = amt
		case "oct_wht":
			page.OctoberTax.WHT = amt
		case "oct_dst":
			page.OctoberTax.DST = amt
		case "oct_other":
			page.OctoberTax.Other = amt
		case "total_delta_pct":
			page.Deltas.TotalPct = amt
		case "vat_delta_pct":
			page.Deltas.VatPct = amt
		case "wht_delta_pct":
			page.Deltas.WhtPct = amt
		case "pending_delta_pct":
			page.Deltas.PendingPct = amt
		}
	}
	if err := bfRows.Err(); err != nil {
		return page, err
	}

	return page, nil
}

func (h *Handler) tax(w http.ResponseWriter, r *http.Request) {
	page, err := h.loadTax(r.Context())
	if err != nil {
		slog.Error("load tax page failed", "err", err)
		httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Could not load tax & compliance ledger.")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, page)
}

func (h *Handler) resendTaxEfris(w http.ResponseWriter, r *http.Request) {
	refID := strings.TrimSpace(chi.URLParam(r, "id"))
	if refID == "" {
		httpx.WriteError(w, http.StatusBadRequest, "bad_request", "Transaction reference is required.")
		return
	}
	u := identity.UserFrom(r.Context())
	by := strings.TrimSpace(u.FullName)
	if by == "" {
		by = "Finance Admin"
	}
	now := h.now().UTC()
	var updated TaxTxnDTO
	var notFound, alreadyDone bool

	err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		err := tx.QueryRow(r.Context(), `
			SELECT txn_no, ref_id, txn_date, invoice_no, customer, kind, txn_type, taxable, tax_type, method, notes, efris_status, efris_receipt
			FROM maple_tax_transactions
			WHERE ref_id = $1
			FOR UPDATE`, refID).
			Scan(&updated.N, &updated.ID, &updated.Date, &updated.Invoice, &updated.Customer, &updated.Kind, &updated.Type, &updated.Taxable, &updated.TaxType, &updated.Method, &updated.Notes, &updated.Efris, &updated.EfrisReceipt)
		if err == pgx.ErrNoRows {
			notFound = true
			return nil
		}
		if err != nil {
			return err
		}
		if updated.Efris == "Submitted" {
			alreadyDone = true
			return nil
		}
		var seq int64
		err = tx.QueryRow(r.Context(), `
			INSERT INTO maple_brought_forward (page, measure, period, amount)
			VALUES ('tax', 'efris_seq', 'all', 7801)
			ON CONFLICT (page, measure, period)
			DO UPDATE SET amount = maple_brought_forward.amount + 1
			RETURNING amount`).Scan(&seq)
		if err != nil {
			return err
		}
		receipt := fmt.Sprintf("EFRIS-%s-%d", strings.ReplaceAll(updated.Date, "-", ""), seq)
		if _, err := tx.Exec(r.Context(), `
			UPDATE maple_tax_transactions
			SET efris_status = 'Submitted', efris_receipt = $1
			WHERE ref_id = $2`, receipt, updated.ID); err != nil {
			return err
		}
		updated.Efris = "Submitted"
		updated.EfrisReceipt = &receipt
		auditLine := fmt.Sprintf("%s • %s resent %s to eFRIS (%s)", now.In(eat).Format("Jan 2, 2006"), by, updated.ID, receipt)
		_, err = tx.Exec(r.Context(), `INSERT INTO maple_tax_audit (entry, created_at) VALUES ($1, $2)`, auditLine, now)
		return err
	})
	if err != nil {
		slog.Error("resend tax efris failed", "ref_id", refID, "err", err)
		httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Could not resend transaction to eFRIS.")
		return
	}
	if notFound {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Tax transaction not found.")
		return
	}
	if alreadyDone {
		httpx.WriteError(w, http.StatusConflict, "already_submitted", fmt.Sprintf("%s is already accepted by eFRIS.", refID))
		return
	}
	page, err := h.loadTax(r.Context())
	if err != nil {
		slog.Error("reload tax after efris resend failed", "err", err)
		httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Resent to eFRIS, but could not reload page.")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{
		"txn":  updated,
		"page": page,
	})
}

func (h *Handler) fileTaxReturn(w http.ResponseWriter, r *http.Request) {
	filingID := strings.TrimSpace(chi.URLParam(r, "id"))
	if filingID == "" {
		httpx.WriteError(w, http.StatusBadRequest, "bad_request", "Filing ID is required.")
		return
	}
	u := identity.UserFrom(r.Context())
	by := strings.TrimSpace(u.FullName)
	if by == "" {
		by = "Finance Admin"
	}
	now := h.now().UTC()
	filedLabel := now.In(eat).Format("Jan 2, 2006")
	var updated TaxFilingDTO
	var notFound, alreadyDone bool

	err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		err := tx.QueryRow(r.Context(), `
			SELECT filing_id, title, due_date, done, filed_on
			FROM maple_tax_filings
			WHERE filing_id = $1
			FOR UPDATE`, filingID).
			Scan(&updated.ID, &updated.Title, &updated.Due, &updated.Done, &updated.FiledOn)
		if err == pgx.ErrNoRows {
			notFound = true
			return nil
		}
		if err != nil {
			return err
		}
		if updated.Done {
			alreadyDone = true
			return nil
		}
		if _, err := tx.Exec(r.Context(), `
			UPDATE maple_tax_filings
			SET done = TRUE, filed_on = $1
			WHERE filing_id = $2`, filedLabel, updated.ID); err != nil {
			return err
		}
		updated.Done = true
		updated.FiledOn = filedLabel
		auditLine := fmt.Sprintf("%s • %s filed %s on the URA portal", filedLabel, by, updated.Title)
		_, err = tx.Exec(r.Context(), `INSERT INTO maple_tax_audit (entry, created_at) VALUES ($1, $2)`, auditLine, now)
		return err
	})
	if err != nil {
		slog.Error("file tax return failed", "filing_id", filingID, "err", err)
		httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Could not file tax return.")
		return
	}
	if notFound {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Tax filing not found.")
		return
	}
	if alreadyDone {
		httpx.WriteError(w, http.StatusConflict, "already_filed", fmt.Sprintf("%s is already filed.", updated.Title))
		return
	}
	page, err := h.loadTax(r.Context())
	if err != nil {
		slog.Error("reload tax after filing failed", "err", err)
		httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Filing recorded, but could not reload page.")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{
		"filing": updated,
		"page":   page,
	})
}

func (h *Handler) syncTaxEfris(w http.ResponseWriter, r *http.Request) {
	now := h.now().UTC()
	var submittedCount int
	if err := h.pool.QueryRow(r.Context(), `SELECT COUNT(*) FROM maple_tax_transactions WHERE efris_status = 'Submitted'`).Scan(&submittedCount); err != nil {
		slog.Error("count efris submitted failed", "err", err)
		httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Could not sync eFRIS.")
		return
	}
	auditLine := fmt.Sprintf("%s • eFRIS sync completed (%d receipts up to date)", now.In(eat).Format("Jan 2, 2006 15:04"), submittedCount)
	if _, err := h.pool.Exec(r.Context(), `INSERT INTO maple_tax_audit (entry, created_at) VALUES ($1, $2)`, auditLine, now); err != nil {
		slog.Error("record efris sync audit failed", "err", err)
		httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Could not record eFRIS sync.")
		return
	}
	page, err := h.loadTax(r.Context())
	if err != nil {
		slog.Error("reload tax after efris sync failed", "err", err)
		httpx.WriteError(w, http.StatusInternalServerError, "server_error", "eFRIS synced, but could not reload page.")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{
		"synced_count": submittedCount,
		"page":         page,
	})
}
