package books_test

import (
	"archive/zip"
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"io"
	"math/rand/v2"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/archive"
	"github.com/O-Mario88/maple-online-School/api/internal/books"
	"github.com/O-Mario88/maple-online-School/api/internal/ledger"
	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

// archivedWorld is world with a write-once archive in a temporary folder.
func archivedWorld(t *testing.T) (*testkit.World, string) {
	w := testkit.New(t)
	dir := t.TempDir()
	r := chi.NewRouter()
	w.Auth.Mount(r)
	books.NewHandler(w.Pool, w.Auth.RequireUser, books.WithArchive(archive.Local{Dir: dir})).Mount(r)
	w.Router = r
	return w, dir
}

// The year's ISA 230 pack (the audit and tax spec, Tier 3) holds its trial balance, general ledger, nightly audit
// runs, adjustments, registers and the chain's head; once the auditor has signed, one admin uploads the signed report
// and another confirms the lock, which keeps the report and the pack in the write-once archive for five years and
// locks the year against anything more.
func TestTheAuditedYearIsPackedArchivedAndLockedByTwoAdmins(t *testing.T) {
	w, dir := archivedWorld(t)
	maker, checker := w.Person("admin", "", 0), w.Person("admin", "", 0)
	start := time.Date(1100+rand.IntN(800), time.July, 1, 0, 0, 0, 0, time.UTC)
	fy := ledger.FiscalYear(start)
	sale := "lock-test-sale:" + fy
	ctx := context.Background()
	t.Cleanup(func() {
		err := pgx.BeginFunc(ctx, w.Pool, func(tx pgx.Tx) error {
			for _, q := range []string{
				`SELECT set_config('maple.ledger_purge', 'on', true) WHERE $1 <> $2`,
				`DELETE FROM fiscal_years WHERE fiscal_year = $2 AND $1 <> ''`,
				`DELETE FROM journal_lines WHERE entry_id IN (SELECT id FROM journal_entries WHERE idempotency_key = $1) AND $2 <> ''`,
				`DELETE FROM journal_entries WHERE idempotency_key = $1 AND $2 <> ''`,
			} {
				if _, err := tx.Exec(ctx, q, sale, fy); err != nil {
					return err
				}
			}
			return nil
		})
		if err != nil {
			t.Errorf("cleaning up: %v", err)
		}
	})
	if err := pgx.BeginFunc(ctx, w.Pool, func(tx pgx.Tx) error {
		_, err := ledger.Post(ctx, tx, ledger.Entry{Key: sale, Stream: ledger.B2CMarketplace, Date: start.AddDate(0, 3, 0),
			Lines: []ledger.Line{{Account: ledger.OperatingBank, Debit: 400_000}, {Account: ledger.B2CRevenue, Credit: 400_000}}})
		return err
	}); err != nil {
		t.Fatal(err)
	}

	code, body := w.Raw(maker, httptest.NewRequest(http.MethodGet, yearEndPath+"pack.zip?fy="+fy, nil))
	if code != http.StatusOK {
		t.Fatalf("the pack: %d %.200s", code, body)
	}
	files := unzip(t, []byte(body))
	for _, name := range []string{"manifest.json", "A_audit_runs.csv", "A_audit_exceptions.csv", "A_maker_checker.csv", "A_tax_obligations.csv", "A_tax_alert_logs.csv",
		"B_trial_balance.csv", "C_general_ledger.csv", "C_fixed_assets.csv", "C_wht_ledger.csv", "C_year_end_adjustments.csv"} {
		if _, ok := files[name]; !ok {
			t.Errorf("the pack has no %s", name)
		}
	}
	if !strings.Contains(files["C_general_ledger.csv"], sale) || !strings.Contains(files["B_trial_balance.csv"], ledger.B2CRevenue) {
		t.Errorf("the pack's ledger: %.300s", files["C_general_ledger.csv"])
	}
	var manifest struct {
		FiscalYear string            `json:"fiscal_year"`
		Files      map[string]string `json:"files"`
	}
	if err := json.Unmarshal([]byte(files["manifest.json"]), &manifest); err != nil || manifest.FiscalYear != fy || manifest.Files["C_general_ledger.csv"] != sum([]byte(files["C_general_ledger.csv"])) {
		t.Errorf("the manifest: %v %s", err, files["manifest.json"])
	}

	report := []byte("%PDF-1.7 signed auditor's report " + fy)
	if code, got := lockForm(w, maker, fy, []byte("not a pdf")); code != http.StatusBadRequest {
		t.Errorf("a report that isn't a PDF: %d %v", code, got)
	}
	code, got := lockForm(w, maker, fy, report)
	if code != http.StatusOK || got["status"] != "LOCK_PROPOSED" || got["report_sha256"] != sum(report) {
		t.Fatalf("proposing the lock: %d %v", code, got)
	}
	confirm := map[string]any{"fiscal_year": fy}
	if code, own := w.Call(maker, http.MethodPost, yearEndPath+"lock/confirm/", confirm); code != http.StatusForbidden || own["code"] != "own_request" {
		t.Errorf("confirming your own lock: %d %v", code, own)
	}
	code, got = w.Call(checker, http.MethodPost, yearEndPath+"lock/confirm/", confirm)
	if code != http.StatusOK || got["status"] != "AUDITED_LOCKED" || got["retain_until"] != start.AddDate(6, 0, -1).Format(time.DateOnly) {
		t.Fatalf("confirming the lock: %d %v", code, got)
	}
	packFile := strings.TrimPrefix(got["pack_uri"].(string), "file://")
	kept, err := os.ReadFile(packFile)
	if err != nil || sum(kept) != got["pack_sha256"] || filepath.Dir(packFile) != filepath.Join(dir, fy) {
		t.Errorf("the archived pack %s: %v", packFile, err)
	}
	if kept, err := os.ReadFile(filepath.Join(dir, fy, "signed-auditor-report-"+sum(report)[:12]+".pdf")); err != nil || !bytes.Equal(kept, report) {
		t.Errorf("the archived report: %v", err)
	}
	adjustment := map[string]any{"fiscal_year": fy, "kind": "AUDIT_ADJUSTMENT", "description": "Late", "lines": []map[string]any{
		{"account": ledger.CloudInfraExpense, "debit_ugx": 1}, {"account": ledger.AccruedExpenses, "credit_ugx": 1}}}
	if code, got := w.Call(maker, http.MethodPost, yearEndPath+"adjustments/", adjustment); code != http.StatusConflict || got["code"] != "year_locked" {
		t.Errorf("adjusting a locked year: %d %v", code, got)
	}
	err = pgx.BeginFunc(ctx, w.Pool, func(tx pgx.Tx) error {
		_, err := ledger.Post(ctx, tx, ledger.Entry{Key: sale + ":late", Stream: ledger.B2CMarketplace, Date: start.AddDate(0, 4, 0),
			Lines: []ledger.Line{{Account: ledger.OperatingBank, Debit: 1}, {Account: ledger.B2CRevenue, Credit: 1}}})
		return err
	})
	if err == nil {
		t.Error("an entry was dated in the locked year")
	}
	if code, got := lockForm(w, maker, fy, report); code != http.StatusConflict || got["code"] != "year_locked" {
		t.Errorf("locking again: %d %v", code, got)
	}
}

func sum(b []byte) string { s := sha256.Sum256(b); return hex.EncodeToString(s[:]) }

func unzip(t *testing.T, b []byte) map[string]string {
	t.Helper()
	z, err := zip.NewReader(bytes.NewReader(b), int64(len(b)))
	if err != nil {
		t.Fatal(err)
	}
	out := map[string]string{}
	for _, f := range z.File {
		r, err := f.Open()
		if err != nil {
			t.Fatal(err)
		}
		data, err := io.ReadAll(r)
		r.Close()
		if err != nil {
			t.Fatal(err)
		}
		out[f.Name] = string(data)
	}
	return out
}

// lockForm proposes the lock with the signed report as the form's "file".
func lockForm(w *testkit.World, user int64, fy string, report []byte) (int, map[string]any) {
	var buf bytes.Buffer
	form := multipart.NewWriter(&buf)
	_ = form.WriteField("fiscal_year", fy)
	part, _ := form.CreateFormFile("file", "report.pdf")
	_, _ = part.Write(report)
	_ = form.Close()
	req := httptest.NewRequest(http.MethodPost, yearEndPath+"lock/", &buf)
	req.Header.Set("Content-Type", form.FormDataContentType())
	code, body := w.Raw(user, req)
	out := map[string]any{}
	_ = json.Unmarshal([]byte(body), &out)
	return code, out
}
