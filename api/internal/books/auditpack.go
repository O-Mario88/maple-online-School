package books

import (
	"archive/zip"
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/csv"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"net/http"
	"sort"
	"strconv"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/ledger"
)

// The year's ISA 230 working-paper pack (the audit and tax spec, Tier 3), as one ZIP. A: internal control and
// hash-chain attestation (the nightly audit runs, their exceptions and how they were resolved, the maker-checker log,
// the chain's head and check in the manifest). B: the trial balance (draft statements come from it). C: lead schedules
// and sub-ledgers (general ledger, fixed asset register, WHT ledger, year-end adjustments). The manifest names each
// file's SHA-256. The evidence vault (D: bank statements, settlement reports, URA receipts, buyout contracts) stays
// with each record and is not copied in.

type packFile struct {
	name  string
	query string
}

// packTables are the pack's CSV files after the trial balance and general ledger, each reading the year from $1 (its
// first day) to $2 (its last).
var packTables = []packFile{
	{"A_audit_runs.csv", `SELECT id, audit_tier, fiscal_year, day, executed_at, status, ledger_head_seq, ledger_head_hash, pack_sha256
		FROM audit_runs WHERE day BETWEEN $1 AND $2 ORDER BY day, id`},
	{"A_audit_exceptions.csv", `SELECT x.id, r.day, x.rule_code, x.severity, x.variance_ugx, x.details_json, x.raised_at,
			COALESCE(NULLIF(u.full_name, ''), u.email) AS resolved_by, x.resolved_at, x.resolution_note
		FROM audit_exceptions x JOIN audit_runs r ON r.id = x.audit_run_id LEFT JOIN accounts_user u ON u.id = x.resolved_by
		WHERE r.day BETWEEN $1 AND $2 ORDER BY r.day, x.id`},
	{"A_maker_checker.csv", `SELECT * FROM (
			SELECT 'bill' AS record, x.ref AS ref, s.action, s.by_name AS person, s.at FROM maple_expense_steps s JOIN maple_expenses x ON x.id = s.expense_id
			UNION ALL SELECT 'payout', r.id::text, 'approved', a.by_name, a.at FROM command_payout_approvals a JOIN command_payout_requests r ON r.id = a.request_id
			UNION ALL SELECT 'fixed asset', f.id::text, 'proposed', COALESCE(NULLIF(u.full_name, ''), u.email), f.proposed_at FROM fixed_assets f JOIN accounts_user u ON u.id = f.proposed_by
			UNION ALL SELECT 'fixed asset', f.id::text, lower(f.status), COALESCE(NULLIF(u.full_name, ''), u.email), f.approved_at FROM fixed_assets f JOIN accounts_user u ON u.id = f.approved_by
			UNION ALL SELECT 'disposal', d.id::text, 'proposed', COALESCE(NULLIF(u.full_name, ''), u.email), d.proposed_at FROM asset_disposals d JOIN accounts_user u ON u.id = d.proposed_by
			UNION ALL SELECT 'disposal', d.id::text, lower(d.status), COALESCE(NULLIF(u.full_name, ''), u.email), d.decided_at FROM asset_disposals d JOIN accounts_user u ON u.id = d.decided_by
			UNION ALL SELECT 'year-end adjustment', j.id::text, 'proposed', COALESCE(NULLIF(u.full_name, ''), u.email), j.proposed_at FROM year_end_adjustments j JOIN accounts_user u ON u.id = j.proposed_by
			UNION ALL SELECT 'year-end adjustment', j.id::text, lower(j.status), COALESCE(NULLIF(u.full_name, ''), u.email), j.decided_at FROM year_end_adjustments j JOIN accounts_user u ON u.id = j.decided_by
			UNION ALL SELECT 'auditor access', g.id::text, 'proposed', COALESCE(NULLIF(u.full_name, ''), u.email), g.proposed_at FROM external_auditor_grants g JOIN accounts_user u ON u.id = g.proposed_by
			UNION ALL SELECT 'auditor access', g.id::text, 'approved', COALESCE(NULLIF(u.full_name, ''), u.email), g.approved_at FROM external_auditor_grants g JOIN accounts_user u ON u.id = g.approved_by
		) log WHERE at >= $1 AND at < $2::date + 1 ORDER BY at, record, ref`},
	{"A_tax_obligations.csv", `SELECT id, obligation_type, period, statutory_due, effective_due, liability_ugx, filed_amount_ugx, nil_return,
			filing_reference, receipt_sha256, filed_at, ura_prn, payment_entry_key, amount_paid_ugx, paid_at, completed_by, verified_by, verified_at, status
		FROM tax_obligations WHERE statutory_due BETWEEN $1 AND $2::date + 184 ORDER BY statutory_due, id`},
	{"A_tax_alert_logs.csv", `SELECT l.id, o.obligation_type, o.period, l.alert_date, l.slot, l.level, l.days_remaining, l.reserve_gap_ugx,
			l.recipients, l.channels, l.sent_at
		FROM tax_alert_logs l JOIN tax_obligations o ON o.id = l.obligation_id WHERE l.alert_date BETWEEN $1 AND $2 ORDER BY l.alert_date, l.id`},
	{"C_fixed_assets.csv", `SELECT id, expense_id, description, tax_class, cost_ugx, book_life_months, in_use_on, status, depreciated_months,
			entry_key FROM fixed_assets WHERE status <> 'Proposed' AND in_use_on <= $2 AND $1::date <= $2::date ORDER BY id`},
	{"C_wht_ledger.csv", `SELECT id, entry_key, teacher_id, expense_ref, payee_name, paid_on, tax_month, classification, tin, gross_ugx, vat_ugx, base_ugx, rate_bp,
			wht_ugx, net_ugx, ura_prn, remitted_at FROM wht_ledgers WHERE paid_on BETWEEN $1 AND $2 ORDER BY paid_on, id`},
	{"C_year_end_adjustments.csv", `SELECT id, kind, description, lines, status, proposed_at, decided_at, note, entry_key
		FROM year_end_adjustments WHERE year_start = $1 AND $1::date <= $2::date ORDER BY id`},
}

// packManifest is the pack's manifest.json.
type packManifest struct {
	FiscalYear string            `json:"fiscal_year"`
	YearEnd    string            `json:"year_end"`
	ChainHead  ledger.ChainLink  `json:"chain_head"`
	ChainCheck ledger.ChainCheck `json:"chain_check"`
	Files      map[string]string `json:"files"`
	Note       string            `json:"note"`
}

// buildPack writes the pack of the year starting start. Its files are dated the year's last day, so the same books
// give the same bytes.
func buildPack(ctx context.Context, tx pgx.Tx, start time.Time) ([]byte, error) {
	end := start.AddDate(1, 0, -1)
	files := map[string][]byte{}
	tb, err := ledger.TrialBalanceFor(ctx, tx, start)
	if err != nil {
		return nil, err
	}
	if files["B_trial_balance.csv"], err = trialBalanceCSV(tb); err != nil {
		return nil, err
	}
	var gl bytes.Buffer
	if err := ledger.WriteGeneralLedger(ctx, tx, start, &gl); err != nil {
		return nil, err
	}
	files["C_general_ledger.csv"] = gl.Bytes()
	for _, f := range packTables {
		if files[f.name], err = queryCSV(ctx, tx, f.query, start, end); err != nil {
			return nil, fmt.Errorf("the pack's %s: %w", f.name, err)
		}
	}
	m := packManifest{FiscalYear: ledger.FiscalYear(start), YearEnd: end.Format(time.DateOnly), Files: map[string]string{},
		Note: "Internal working papers prepared for the external auditor (ISA 230). Not the statutory auditor's report."}
	if m.ChainHead, err = ledger.ChainHead(ctx, tx); err != nil {
		return nil, err
	}
	if m.ChainCheck, err = ledger.VerifyChain(ctx, tx, 0); err != nil {
		return nil, err
	}
	for name, data := range files {
		m.Files[name] = sha256Hex(data)
	}
	if files["manifest.json"], err = json.MarshalIndent(m, "", "  "); err != nil {
		return nil, err
	}
	return zipFiles(files, end)
}

func sha256Hex(b []byte) string { s := sha256.Sum256(b); return hex.EncodeToString(s[:]) }

func zipFiles(files map[string][]byte, dated time.Time) ([]byte, error) {
	names := make([]string, 0, len(files))
	for name := range files {
		names = append(names, name)
	}
	sort.Strings(names)
	var buf bytes.Buffer
	z := zip.NewWriter(&buf)
	for _, name := range names {
		w, err := z.CreateHeader(&zip.FileHeader{Name: name, Method: zip.Deflate, Modified: dated})
		if err != nil {
			return nil, err
		}
		if _, err := w.Write(files[name]); err != nil {
			return nil, err
		}
	}
	if err := z.Close(); err != nil {
		return nil, err
	}
	return buf.Bytes(), nil
}

func trialBalanceCSV(tb ledger.TrialBalance) ([]byte, error) {
	var buf bytes.Buffer
	w := csv.NewWriter(&buf)
	_ = w.Write([]string{"account", "name", "type", "debit_ugx", "credit_ugx"})
	for _, l := range tb.Lines {
		_ = w.Write([]string{l.Account, ledger.CSVSafe(l.Name), l.Type, strconv.FormatInt(l.Debit, 10), strconv.FormatInt(l.Credit, 10)})
	}
	_ = w.Write([]string{"", "Total", "", strconv.FormatInt(tb.Debits, 10), strconv.FormatInt(tb.Credits, 10)})
	w.Flush()
	return buf.Bytes(), w.Error()
}

// queryCSV writes a query's rows as CSV under its column names.
func queryCSV(ctx context.Context, tx pgx.Tx, query string, args ...any) ([]byte, error) {
	rows, err := tx.Query(ctx, query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var buf bytes.Buffer
	w := csv.NewWriter(&buf)
	var header []string
	for _, f := range rows.FieldDescriptions() {
		header = append(header, f.Name)
	}
	if err := w.Write(header); err != nil {
		return nil, err
	}
	for rows.Next() {
		values, err := rows.Values()
		if err != nil {
			return nil, err
		}
		record := make([]string, len(values))
		for i, v := range values {
			record[i] = csvValue(v)
		}
		if err := w.Write(record); err != nil {
			return nil, err
		}
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	w.Flush()
	return buf.Bytes(), w.Error()
}

func csvValue(v any) string {
	switch x := v.(type) {
	case nil:
		return ""
	case time.Time:
		if x.Hour() == 0 && x.Minute() == 0 && x.Second() == 0 && x.Nanosecond() == 0 {
			return x.Format(time.DateOnly)
		}
		return x.UTC().Format(time.RFC3339)
	case string:
		return ledger.CSVSafe(x)
	case []byte:
		return ledger.CSVSafe(string(x))
	case map[string]any, []any:
		b, _ := json.Marshal(x)
		return string(b)
	default:
		return fmt.Sprint(x)
	}
}

// writePack answers the pack of the year starting start as a download.
func (h *Handler) writePack(w http.ResponseWriter, r *http.Request, start time.Time) {
	var pack []byte
	err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) (err error) {
		pack, err = buildPack(r.Context(), tx, start)
		return err
	})
	if err != nil {
		fail(w, "build the audit pack", err)
		return
	}
	w.Header().Set("Content-Type", "application/zip")
	w.Header().Set("Content-Disposition", `attachment; filename="maple-audit-pack-`+ledger.FiscalYear(start)+`.zip"`)
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(pack)
}

// adminPack is GET /year-end/pack.zip?fy=.
func (h *Handler) adminPack(w http.ResponseWriter, r *http.Request) {
	start, ok := ledger.FiscalYearStart(r.URL.Query().Get("fy"))
	if !ok {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Name the fiscal year like FY2026-27.")
		return
	}
	h.writePack(w, r, start)
}

func (h *Handler) auditorPack(w http.ResponseWriter, r *http.Request) {
	h.writePack(w, r, auditYear(r))
}
