package books_test

import (
	"bytes"
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	mrand "math/rand/v2"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/archive"
	"github.com/O-Mario88/maple-online-School/api/internal/books"
	"github.com/O-Mario88/maple-online-School/api/internal/ledger"
	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

const taxPath = "/api/v1/command/tax/"

// registerVAT sends Maple's VAT certificate with its TIN and start date.
func registerVAT(w *testkit.World, user int64, tin string, from time.Time, certificate []byte) (int, map[string]any) {
	var buf bytes.Buffer
	form := multipart.NewWriter(&buf)
	_ = form.WriteField("tin", tin)
	_ = form.WriteField("effective_from", from.Format(time.DateOnly))
	part, _ := form.CreateFormFile("file", "vat-certificate.pdf")
	_, _ = part.Write(certificate)
	_ = form.Close()
	req := httptest.NewRequest(http.MethodPost, taxPath+"vat-registration/", &buf)
	req.Header.Set("Content-Type", form.FormDataContentType())
	code, body := w.Raw(user, req)
	out := map[string]any{}
	_ = json.Unmarshal([]byte(body), &out)
	return code, out
}

func taxRow(t *testing.T, page map[string]any, customer string) map[string]any {
	t.Helper()
	for _, x := range page["transactions"].([]any) {
		if m := x.(map[string]any); m["customer"] == customer {
			return m
		}
	}
	t.Fatalf("%s's sale is not on the page", customer)
	return nil
}

func obligationOf(t *testing.T, page map[string]any, kind, period string) map[string]any {
	t.Helper()
	for _, x := range page["obligations"].([]any) {
		if m := x.(map[string]any); m["obligation_type"] == kind && m["period"] == period {
			return m
		}
	}
	t.Fatalf("no %s obligation for %s", kind, period)
	return nil
}

// Tax & Compliance (Edwin's mockup; VAT registration decided 14 Dec 2026): Maple's VAT certificate is recorded by one
// admin and verified by another before it starts, from when its sales hold 18% output VAT; the page lists the
// month's VAT sales, sends each to URA's eFRIS for its fiscal receipt (a failed one is sent again), puts the month's
// VAT return on the filing calendar with the VAT the ledger holds, pays it with URA's PRN, keeps the certificate as a
// compliance document and records each step on the audit trail.
func TestTheTaxPageTaxesMaplesSalesAndFilesItsVAT(t *testing.T) {
	y := 5000 + mrand.IntN(900)
	jan := time.Date(y, time.January, 1, 0, 0, 0, 0, time.UTC)
	var now atomic.Value
	now.Store(jan.AddDate(0, 0, -12))
	var failing atomic.Bool
	efris := books.EFRISFunc(func(_ context.Context, r books.FiscalReceipt) (string, error) {
		if failing.Load() && r.Customer == "Hope International" {
			return "", errors.New("eFRIS timed out")
		}
		return "FDN-" + strings.TrimPrefix(r.Reference, "TXN-"), nil
	})
	w := testkit.New(t)
	r := chi.NewRouter()
	w.Auth.Mount(r)
	books.NewHandler(w.Pool, w.Auth.RequireUser, books.WithArchive(archive.Local{Dir: t.TempDir()}), books.WithEFRIS(efris),
		books.WithClock(func() time.Time { return now.Load().(time.Time).Add(9 * time.Hour) })).Mount(r)
	w.Router = r
	maker, checker, student := w.Person("admin", "", 0), w.Person("admin", "", 0), w.Person("student", "", 0)
	ctx := context.Background()
	b := make([]byte, 4)
	_, _ = rand.Read(b)
	prefix := "tax:" + hex.EncodeToString(b) + ":"
	month := jan.Format("2006-01")
	t.Cleanup(func() {
		years := fmt.Sprintf(`(period LIKE '%d%%' OR period LIKE '%d%%' OR period LIKE 'FY%d%%' OR period LIKE 'FY%d%%')`, y-1, y, y-1, y)
		err := pgx.BeginFunc(ctx, w.Pool, func(tx pgx.Tx) error {
			mine := `SELECT id FROM journal_entries WHERE starts_with(idempotency_key, $1) OR idempotency_key = 'vat:remit:' || $2`
			for _, q := range []string{
				`SELECT set_config('maple.ledger_purge', 'on', true) WHERE $1 <> $2`,
				`DELETE FROM tax_alert_logs WHERE obligation_id IN (SELECT id FROM tax_obligations WHERE ` + years + `) AND $1 <> $2`,
				`DELETE FROM tax_obligations WHERE ` + years + ` AND $1 <> $2`,
				`DELETE FROM maple_efris_receipts WHERE starts_with(entry_key, $1) AND $2 <> ''`,
				`DELETE FROM ledger_deferrals WHERE starts_with(idempotency_key, $1) AND $2 <> ''`,
				`DELETE FROM journal_lines WHERE entry_id IN (` + mine + `)`,
				`DELETE FROM journal_entries WHERE id IN (` + mine + `) AND reverses_id IS NOT NULL`,
				`DELETE FROM journal_entries WHERE id IN (` + mine + `)`,
				`DELETE FROM maple_vat_registration WHERE $1 <> $2`,
			} {
				if _, err := tx.Exec(ctx, q, prefix, month); err != nil {
					return fmt.Errorf("%s: %w", q, err)
				}
			}
			_, err := tx.Exec(ctx, `DELETE FROM maple_tax_audit WHERE user_id = ANY($1)`, []int64{maker, checker})
			return err
		})
		if err != nil {
			t.Errorf("clean up: %v", err)
		}
	})

	if code, _ := w.Call(student, http.MethodGet, taxPath, nil); code != http.StatusForbidden {
		t.Fatalf("a student sees Maple's taxes: %d", code)
	}
	code, page := w.Call(maker, http.MethodGet, taxPath+"?month="+month, nil)
	if code != http.StatusOK || page["registration"] != nil {
		t.Fatalf("before registering: %d %v", code, page["registration"])
	}

	// One admin records URA's certificate, another verifies it before it starts.
	certificate := []byte("%PDF-1.4 URA VAT certificate")
	if code, _ := registerVAT(w, maker, "12345", jan, certificate); code != http.StatusBadRequest {
		t.Errorf("a TIN is ten digits: %d", code)
	}
	if code, _ := registerVAT(w, maker, "1000123456", jan, []byte("not a pdf")); code != http.StatusBadRequest {
		t.Errorf("the certificate is a PDF: %d", code)
	}
	if code, out := registerVAT(w, maker, "1000123456", jan, certificate); code != http.StatusCreated {
		t.Fatalf("recording the registration: %d %v", code, out)
	}
	if code, _ := w.Call(maker, http.MethodPost, taxPath+"vat-registration/verify/", nil); code != http.StatusConflict {
		t.Errorf("its recorder verifies it: %d", code)
	}
	if code, out := w.Call(checker, http.MethodPost, taxPath+"vat-registration/verify/", nil); code != http.StatusOK {
		t.Fatalf("a second admin verifies it: %d %v", code, out)
	}

	// January's sales hold their VAT.
	err := pgx.BeginFunc(ctx, w.Pool, func(tx pgx.Tx) error {
		for _, s := range []ledger.SubscriptionPayment{
			{Key: prefix + "amina", Stream: ledger.B2CMarketplace, Date: jan.AddDate(0, 0, 25), Gross: 125_000, Method: "mtn_momo", Months: 1, Customer: "Amina Namubiru", What: "Subject Purchase"},
			{Key: prefix + "green", Stream: ledger.B2BInstitutional, Date: jan.AddDate(0, 0, 25), Gross: 1_180_000, Method: "bank", Months: 3, Customer: "Green Valley Academy", What: "Invoice"},
			{Key: prefix + "hope", Stream: ledger.B2CMarketplace, Date: jan.AddDate(0, 0, 22), Gross: 59_000, Method: "card", Months: 1, Customer: "Hope International", What: "Live Class"},
		} {
			if err := ledger.RecordSubscription(ctx, tx, s); err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
	now.Store(jan.AddDate(0, 0, 27))
	_, page = w.Call(maker, http.MethodGet, taxPath+"?month="+month, nil)
	reg := page["registration"].(map[string]any)
	if reg["tin"] != "1000123456" || reg["verified"] != true || reg["effective_from"] != jan.Format(time.DateOnly) {
		t.Errorf("the registration: %v", reg)
	}
	totals := page["totals"].(map[string]any)
	if totals["vat"] != float64(19_068+180_000+9_000) {
		t.Errorf("January's VAT: %v", totals)
	}
	green := taxRow(t, page, "Green Valley Academy")
	if green["kind"] != "Institution" || green["taxable"] != float64(1_000_000) || green["tax"] != float64(180_000) || green["tax_type"] != "VAT" ||
		green["method"] != "Bank Transfer" || green["type"] != "Invoice" || green["status"] != "Pending" {
		t.Errorf("Green Valley's sale: %v", green)
	}
	if amina := taxRow(t, page, "Amina Namubiru"); amina["kind"] != "Individual" || amina["tax"] != float64(19_068) || amina["method"] != "MTN MoMo" {
		t.Errorf("Amina's sale: %v", amina)
	}
	if e := page["efris"].(map[string]any); e["connected"] != true || e["waiting"] != float64(3) {
		t.Errorf("eFRIS before a sync: %v", e)
	}

	// eFRIS gives each sale its fiscal receipt; a failed one is sent again.
	failing.Store(true)
	code, out := w.Call(maker, http.MethodPost, taxPath+"efris/sync/", map[string]any{"month": month})
	if code != http.StatusOK || out["submitted"] != float64(2) || out["failed"] != float64(1) {
		t.Fatalf("the sync: %d %v", code, out)
	}
	_, page = w.Call(maker, http.MethodGet, taxPath+"?month="+month, nil)
	hope := taxRow(t, page, "Hope International")
	if hope["status"] != "Failed" || hope["efris_receipt"] != nil {
		t.Errorf("Hope's receipt failed: %v", hope)
	}
	green = taxRow(t, page, "Green Valley Academy")
	if green["status"] != "Submitted" || green["efris_receipt"] != "FDN-"+strings.TrimPrefix(green["reference"].(string), "TXN-") {
		t.Errorf("Green Valley's receipt: %v", green)
	}
	failing.Store(false)
	resend := taxPath + "transactions/" + hope["reference"].(string) + "/efris/"
	if code, out := w.Call(maker, http.MethodPost, resend, nil); code != http.StatusOK || out["status"] != "Submitted" {
		t.Errorf("sending Hope's again: %d %v", code, out)
	}
	if code, _ := w.Call(maker, http.MethodPost, resend, nil); code != http.StatusConflict {
		t.Errorf("an accepted receipt is sent once: %d", code)
	}

	// Each sale's tax invoice and, once eFRIS accepted it, its submission receipt download as PDFs.
	sale := func(ref, kind string) (int, string) {
		return w.Raw(maker, httptest.NewRequest(http.MethodGet, taxPath+"transactions/"+ref+"/documents/"+kind+"/", nil))
	}
	if code, body := sale(green["reference"].(string), "invoice"); code != http.StatusOK || !strings.HasPrefix(body, "%PDF") ||
		!strings.Contains(body, green["invoice"].(string)) || !strings.Contains(body, "Green Valley Academy") || !strings.Contains(body, "180,000") {
		t.Errorf("Green Valley's tax invoice: %d %.80q", code, body)
	}
	if code, body := sale(green["reference"].(string), "efris"); code != http.StatusOK || !strings.Contains(body, green["efris_receipt"].(string)) {
		t.Errorf("Green Valley's eFRIS receipt: %d %.80q", code, body)
	}
	if code, _ := sale(green["reference"].(string), "contract"); code != http.StatusNotFound {
		t.Errorf("a sale has only its invoice and receipt: %d", code)
	}
	if code, _ := sale("TXN-00000000-000", "invoice"); code != http.StatusNotFound {
		t.Errorf("an unknown sale: %d", code)
	}
	if code, _ := w.Call(student, http.MethodGet, taxPath+"transactions/"+green["reference"].(string)+"/documents/invoice/", nil); code != http.StatusForbidden {
		t.Errorf("a learner can't read Maple's invoices: %d", code)
	}

	// January's VAT return is on the calendar with what the ledger holds, and is paid with URA's PRN.
	now.Store(jan.AddDate(0, 1, 3))
	if _, opened := w.Call(maker, http.MethodGet, taxPath, nil); opened["month"] != month {
		t.Errorf("with no month asked, the page opens at the newest month with taxed sales: %v", opened["month"])
	}
	_, page = w.Call(maker, http.MethodGet, taxPath+"?month="+month, nil)
	if o := obligationOf(t, page, ledger.ObligationVAT, month); o["liability_ugx"] != float64(208_068) {
		t.Errorf("the VAT return: %v", o)
	}
	pay := map[string]any{"prn": "PRN-VAT-" + month, "paid_on": jan.AddDate(0, 1, 3).Format(time.DateOnly)}
	if code, out := w.Call(maker, http.MethodPost, taxPath+"vat/"+month+"/remit/", pay); code != http.StatusOK || out["amount_ugx"] != float64(208_068) {
		t.Fatalf("paying January's VAT: %d %v", code, out)
	}
	if code, _ := w.Call(maker, http.MethodPost, taxPath+"vat/"+month+"/remit/", pay); code != http.StatusConflict {
		t.Errorf("a month's VAT is paid once: %d", code)
	}
	_, page = w.Call(maker, http.MethodGet, taxPath+"?month="+month, nil)
	if o := obligationOf(t, page, ledger.ObligationVAT, month); o["status"] != "PAID_UNFILED" || o["ura_prn"] != "PRN-VAT-"+month {
		t.Errorf("the return sees the payment: %v", o)
	}

	// The certificate is a compliance document, and every step is on the audit trail.
	var docID string
	for _, d := range page["documents"].([]any) {
		if m := d.(map[string]any); m["name"] == "VAT Registration Certificate.pdf" {
			docID = m["id"].(string)
		}
	}
	req := httptest.NewRequest(http.MethodGet, taxPath+"documents/"+docID+"/", nil)
	if code, body := w.Raw(maker, req); code != http.StatusOK || body != string(certificate) {
		t.Errorf("the certificate downloads: %d %q", code, body)
	}
	trail := jsonOf(t, page["audit"])
	for _, want := range []string{"recorded Maple's VAT registration", "verified Maple's VAT registration", "eFRIS", "paid January " + fmt.Sprint(y) + " VAT"} {
		if !strings.Contains(trail, want) {
			t.Errorf("the audit trail has no %q: %s", want, trail)
		}
	}
	if trend := page["trend"].([]any); len(trend) != 6 || trend[5].(map[string]any)["month"] != month {
		t.Errorf("the trend is the six months to January: %v", trend)
	}
}
