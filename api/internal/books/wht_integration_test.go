package books_test

import (
	"context"
	"fmt"
	"math/rand/v2"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/ledger"
	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

const whtPath = "/api/v1/command/wht/"

// whtMonth pays a resident teacher in a far-off month, as the payout run does, and removes it all afterwards.
func whtMonth(t *testing.T, w *testkit.World, teacher int64) time.Time {
	t.Helper()
	month := time.Date(1100+rand.IntN(800), time.Month(1+rand.IntN(12)), 1, 0, 0, 0, 0, time.UTC)
	key := fmt.Sprintf("payout:wht-test-%d", month.Unix())
	remit := "wht:remit:" + month.Format("2006-01")
	t.Cleanup(func() {
		ctx := context.Background()
		err := pgx.BeginFunc(ctx, w.Pool, func(tx pgx.Tx) error {
			for _, q := range []string{
				`SELECT set_config('maple.ledger_purge', 'on', true) WHERE $1 <> $2`,
				`DELETE FROM wht_ledgers WHERE entry_key = $1 AND $2 <> ''`,
				`DELETE FROM journal_lines WHERE entry_id IN (SELECT id FROM journal_entries WHERE idempotency_key IN ($1, $2))`,
				`DELETE FROM journal_entries WHERE idempotency_key IN ($1, $2)`,
			} {
				if _, err := tx.Exec(ctx, q, key, remit); err != nil {
					return err
				}
			}
			return nil
		})
		if err != nil {
			t.Errorf("remove the WHT test month: %v", err)
		}
	})
	profile := ledger.TaxProfile{Class: ledger.TaxResident, TIN: "1000000001", RateBP: 600}
	p := ledger.DefaultPolicy
	wht := p.WHTFor(profile, 1_500_000)
	day := month.AddDate(0, 0, 9)
	err := pgx.BeginFunc(t.Context(), w.Pool, func(tx pgx.Tx) error {
		if _, err := ledger.Post(t.Context(), tx, p.TeacherPayout(key, day, teacher, 1_500_000, ledger.OperatingBank, wht)); err != nil {
			return err
		}
		return ledger.RecordWHT(t.Context(), tx, ledger.WHTRecord{Key: key, Teacher: teacher, PaidOn: day, Profile: profile, Gross: 1_500_000, WHT: wht})
	})
	if err != nil {
		t.Fatal(err)
	}
	return month
}

// Maple's admins run the monthly WHT cycle (phase 27g): lock the past month, export URA's schedule, then record the
// PRN payment from the tax reserve bank.
func TestMaplesAdminsRunTheMonthlyWHTCycle(t *testing.T) {
	w, _, _ := payWorld(t)
	admin, teacher := w.Person("admin", "", 0), w.Person("teacher", "", 0)
	month := whtMonth(t, w, teacher)
	m := whtPath + month.Format("2006-01") + "/"
	paid := month.AddDate(0, 1, 14).Format("2006-01-02")

	if code, _ := w.Call(teacher, http.MethodGet, whtPath, nil); code != http.StatusForbidden {
		t.Errorf("a teacher opening the WHT months: %d", code)
	}
	if code, out := w.Call(admin, http.MethodPost, m+"remit/", map[string]any{"prn": "PRN-1", "paid_on": paid}); code != http.StatusConflict {
		t.Errorf("remitting an unlocked month: %d %v", code, out)
	}
	code, out := w.Call(admin, http.MethodPost, m+"lock/", nil)
	if code != http.StatusOK || out["month"].(map[string]any)["resident_ugx"].(float64) != 90_000 || out["month"].(map[string]any)["locked_at"] == nil {
		t.Fatalf("locking the month: %d %v", code, out)
	}
	code, csv := w.Raw(admin, httptest.NewRequest(http.MethodGet, m+"schedule.csv", nil))
	if code != http.StatusOK || !strings.HasPrefix(csv, "Payee TIN,Payee name,Residency,Nature of payment,Payment date,Base (UGX),Rate (%),WHT (UGX)\n") ||
		!strings.Contains(csv, "1000000001,") || !strings.Contains(csv, ",RESIDENT,PROFESSIONAL_FEES,"+month.AddDate(0, 0, 9).Format("2006-01-02")+",1500000,6.00,90000") {
		t.Errorf("the URA schedule: %d %q", code, csv)
	}
	if code, out := w.Call(admin, http.MethodPost, m+"remit/", map[string]any{"prn": "", "paid_on": paid}); code != http.StatusBadRequest {
		t.Errorf("remitting without a PRN: %d %v", code, out)
	}
	code, out = w.Call(admin, http.MethodPost, m+"remit/", map[string]any{"prn": "PRN-1100-0001", "paid_on": paid})
	if code != http.StatusOK || out["month"].(map[string]any)["ura_prn"] != "PRN-1100-0001" {
		t.Fatalf("recording the remittance: %d %v", code, out)
	}
	if code, _ := w.Call(admin, http.MethodPost, m+"remit/", map[string]any{"prn": "PRN-again", "paid_on": paid}); code != http.StatusConflict {
		t.Errorf("remitting twice: %d", code)
	}
	code, out = w.Call(admin, http.MethodGet, whtPath, nil)
	if code != http.StatusOK || !strings.Contains(fmt.Sprint(out["months"]), "PRN-1100-0001") {
		t.Errorf("the WHT months: %d %v", code, out)
	}
	if code, _ := w.Call(admin, http.MethodPost, whtPath+"1100-13/lock/", nil); code != http.StatusNotFound {
		t.Errorf("a month that doesn't exist: %d", code)
	}
}
