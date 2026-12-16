// Maple Command › Finance › Platform Financial Reports (GET/POST /api/v1/command/reports/):
// builds auditable financial statements directly from Maple's Corporate General Ledger
// (maple_gl_accounts, maple_gl_entries, maple_gl_lines), combines with prior-year comparatives and
// YTD cash-flow classifications in maple_brought_forward (page = 'reports'), and records every
// generated statement with its deterministic FNV-1a ledger checksum in maple_financial_reports.
package books

import (
	"context"
	"fmt"
	"log/slog"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
)

const reportsPath = "/api/v1/command/reports/"

type CashFlowYtdDTO struct {
	Operating int64 `json:"operating"`
	Investing int64 `json:"investing"`
	Financing int64 `json:"financing"`
}

type GeneratedReportDTO struct {
	ID       string `json:"id"`
	Kind     string `json:"kind"`
	Period   string `json:"period"`
	Format   string `json:"format"`
	By       string `json:"by"`
	At       string `json:"at"`
	Entries  int    `json:"entries"`
	Checksum string `json:"checksum"`
	Headline int64  `json:"headline"`
}

type ReportsPage struct {
	Ledger       LedgerPage           `json:"ledger"`
	PriorYear    map[string]int64     `json:"prior_year"`
	CashFlowYtd  CashFlowYtdDTO       `json:"cash_flow_ytd"`
	Periods      []string             `json:"periods"`
	Generated    []GeneratedReportDTO `json:"generated"`
	Checksum     string               `json:"checksum"`
	EntriesCount int                  `json:"entries_count"`
}

var allowedReportKinds = map[string]bool{
	"Profit & Loss":     true,
	"Balance Sheet":     true,
	"Cash Flow":         true,
	"Changes in Equity": true,
	"General Ledger":    true,
}

var allowedReportFormats = map[string]bool{
	"PDF (signed)": true,
	"Excel (XLSX)": true,
}

// fnv1aLedgerChecksum matches reports.ts checksum(entries) byte-for-byte.
func fnv1aLedgerChecksum(entries []GLEntryDTO) string {
	var parts []string
	for _, e := range entries {
		var lparts []string
		for _, l := range e.Lines {
			lparts = append(lparts, fmt.Sprintf("%s:%d:%d", l.Account, l.Debit, l.Credit))
		}
		parts = append(parts, fmt.Sprintf("%s|%s|%s|%s", e.ID, e.Status, e.Date, strings.Join(lparts, ",")))
	}
	text := strings.Join(parts, ";")
	var h uint32 = 0x811c9dc5
	for i := 0; i < len(text); i++ {
		h ^= uint32(text[i])
		h *= 0x01000193
	}
	return fmt.Sprintf("%08x", h)
}

func glAccountBalances(accounts []GLAccountDTO, entries []GLEntryDTO) map[string]int64 {
	kindByCode := make(map[string]string, len(accounts))
	for _, a := range accounts {
		kindByCode[a.Code] = a.Type
	}
	bal := make(map[string]int64, len(accounts))
	for _, e := range entries {
		if e.Status != "Posted" {
			continue
		}
		for _, l := range e.Lines {
			t := kindByCode[l.Account]
			if t == "Asset" || t == "Expense" {
				bal[l.Account] += l.Debit - l.Credit
			} else {
				bal[l.Account] += l.Credit - l.Debit
			}
		}
	}
	return bal
}

func reportHeadline(kind string, accounts []GLAccountDTO, entries []GLEntryDTO) int64 {
	if kind == "General Ledger" {
		return int64(len(entries))
	}
	bal := glAccountBalances(accounts, entries)
	if kind == "Balance Sheet" {
		var assets int64
		for _, a := range accounts {
			if a.Type == "Asset" {
				assets += bal[a.Code]
			}
		}
		return assets
	}
	var income, expenses int64
	for _, a := range accounts {
		switch a.Type {
		case "Income":
			income += bal[a.Code]
		case "Expense":
			expenses += bal[a.Code]
		}
	}
	return income - expenses
}

func nextReportNoTx(ctx context.Context, tx pgx.Tx, year int) (string, error) {
	prefixNo := fmt.Sprintf("RPT-%04d-", year)
	var maxNo string
	err := tx.QueryRow(ctx, `
		SELECT COALESCE(max(report_no), $1) FROM maple_financial_reports WHERE report_no LIKE $2`,
		prefixNo+"0040", prefixNo+"%").Scan(&maxNo)
	if err != nil {
		return "", err
	}
	seq, err := strconv.Atoi(strings.TrimPrefix(maxNo, prefixNo))
	if err != nil {
		seq = 40
	}
	return fmt.Sprintf("%s%04d", prefixNo, seq+1), nil
}

func (h *Handler) loadReports(ctx context.Context) (ReportsPage, error) {
	ledger, err := h.loadLedger(ctx)
	if err != nil {
		return ReportsPage{}, err
	}
	page := ReportsPage{
		Ledger:       ledger,
		PriorYear:    map[string]int64{},
		Periods:      []string{"Jan 1 – Oct 31, 2026 (YTD)", "Oct 1 – Oct 31, 2026", "Q3 2026 (Jul – Sep)"},
		Generated:    []GeneratedReportDTO{},
		Checksum:     fnv1aLedgerChecksum(ledger.Entries),
		EntriesCount: len(ledger.Entries),
	}

	bfRows, err := h.pool.Query(ctx, `
		SELECT measure, amount FROM maple_brought_forward
		WHERE page = 'reports' AND period = 'all'`)
	if err != nil {
		return page, fmt.Errorf("load reports brought forward: %w", err)
	}
	defer bfRows.Close()
	for bfRows.Next() {
		var measure string
		var amt int64
		if err := bfRows.Scan(&measure, &amt); err != nil {
			return page, fmt.Errorf("scan reports brought forward: %w", err)
		}
		switch {
		case strings.HasPrefix(measure, "prior:"):
			page.PriorYear[strings.TrimPrefix(measure, "prior:")] = amt
		case measure == "cf_operating":
			page.CashFlowYtd.Operating = amt
		case measure == "cf_investing":
			page.CashFlowYtd.Investing = amt
		case measure == "cf_financing":
			page.CashFlowYtd.Financing = amt
		}
	}
	if err := bfRows.Err(); err != nil {
		return page, err
	}

	rRows, err := h.pool.Query(ctx, `
		SELECT report_no, kind, period_label, format, generated_by, entries_count, ledger_checksum, headline_ugx, generated_at
		FROM maple_financial_reports
		ORDER BY generated_at DESC, id DESC
		LIMIT 50`)
	if err != nil {
		return page, fmt.Errorf("load financial reports: %w", err)
	}
	defer rRows.Close()
	for rRows.Next() {
		var rep GeneratedReportDTO
		var at time.Time
		if err := rRows.Scan(&rep.ID, &rep.Kind, &rep.Period, &rep.Format, &rep.By, &rep.Entries, &rep.Checksum, &rep.Headline, &at); err != nil {
			return page, fmt.Errorf("scan financial report: %w", err)
		}
		rep.At = at.In(eat).Format("Jan 2, 2006 15:04")
		page.Generated = append(page.Generated, rep)
	}
	if err := rRows.Err(); err != nil {
		return page, err
	}

	return page, nil
}

func (h *Handler) reports(w http.ResponseWriter, r *http.Request) {
	page, err := h.loadReports(r.Context())
	if err != nil {
		slog.Error("load financial reports failed", "err", err)
		httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Could not load financial reports.")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, page)
}

func (h *Handler) generateFinancialReport(w http.ResponseWriter, r *http.Request) {
	u := identity.UserFrom(r.Context())
	var req struct {
		Kind   string `json:"kind"`
		Period string `json:"period"`
		Format string `json:"format"`
	}
	if err := httpx.DecodeJSON(r, &req); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "bad_request", "Invalid request body.")
		return
	}
	if !allowedReportKinds[req.Kind] {
		httpx.WriteError(w, http.StatusBadRequest, "bad_request", "Choose a valid financial statement.")
		return
	}
	if !allowedReportFormats[req.Format] {
		httpx.WriteError(w, http.StatusBadRequest, "bad_request", "Choose PDF (signed) or Excel (XLSX).")
		return
	}
	period := strings.TrimSpace(req.Period)
	if period == "" || len(period) > 80 {
		httpx.WriteError(w, http.StatusBadRequest, "bad_request", "Choose a valid reporting period.")
		return
	}

	ledger, err := h.loadLedger(r.Context())
	if err != nil {
		slog.Error("load ledger for report generation failed", "err", err)
		httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Could not read general ledger.")
		return
	}

	actor := strings.TrimSpace(u.FullName)
	if actor == "" {
		actor = "Admin"
	}
	now := h.now().In(eat)
	sum := fnv1aLedgerChecksum(ledger.Entries)
	headline := reportHeadline(req.Kind, ledger.Accounts, ledger.Entries)

	var created GeneratedReportDTO
	err = pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		rptNo, err := nextReportNoTx(r.Context(), tx, now.Year())
		if err != nil {
			return err
		}
		_, err = tx.Exec(r.Context(), `
			INSERT INTO maple_financial_reports (
				report_no, kind, period_label, format, generated_by, by_user_id,
				entries_count, ledger_checksum, headline_ugx, generated_at
			) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
			rptNo, req.Kind, period, req.Format, actor, u.ID,
			len(ledger.Entries), sum, headline, now)
		if err != nil {
			return err
		}
		created = GeneratedReportDTO{
			ID:       rptNo,
			Kind:     req.Kind,
			Period:   period,
			Format:   req.Format,
			By:       actor,
			At:       now.Format("Jan 2, 2006 15:04"),
			Entries:  len(ledger.Entries),
			Checksum: sum,
			Headline: headline,
		}
		return nil
	})
	if err != nil {
		slog.Error("generate financial report failed", "err", err)
		httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Could not generate report.")
		return
	}
	page, err := h.loadReports(r.Context())
	if err != nil {
		httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Could not reload financial reports.")
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, map[string]any{"report": created, "page": page})
}
