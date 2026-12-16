package books_test

import (
	"context"
	"fmt"
	"math/rand/v2"
	"net/http"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/ledger"
	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

const videoBuyoutsPath = "/api/v1/command/video-buyouts/"

// forgetVideoBuyouts removes the buyouts an admin recorded, their ledger entries and WHT rows.
func forgetVideoBuyouts(w *testkit.World, recorder int64) {
	ctx := context.Background()
	_ = pgx.BeginFunc(ctx, w.Pool, func(tx pgx.Tx) error {
		for _, q := range []string{
			`SELECT set_config('maple.ledger_purge', 'on', true) WHERE $1::bigint > 0`,
			`CREATE TEMP TABLE gone ON COMMIT DROP AS SELECT id, entry_key FROM video_buyouts WHERE recorded_by = $1::bigint`,
			`DELETE FROM video_buyouts WHERE id IN (SELECT id FROM gone) AND $1::bigint > 0`,
			`DELETE FROM wht_ledgers WHERE entry_key IN (SELECT entry_key FROM gone) AND $1::bigint > 0`,
			`CREATE TEMP TABLE gone_entries ON COMMIT DROP AS SELECT e.id FROM journal_entries e, gone g
				WHERE e.idempotency_key = g.entry_key OR e.idempotency_key LIKE 'amort:video:' || g.id || ':%' AND $1::bigint > 0`,
			`DELETE FROM journal_lines WHERE entry_id IN (SELECT id FROM gone_entries) AND $1::bigint > 0`,
			`DELETE FROM journal_entries WHERE id IN (SELECT id FROM gone_entries) AND $1::bigint > 0`,
		} {
			if _, err := tx.Exec(ctx, q, recorder); err != nil {
				return err
			}
		}
		return nil
	})
}

// entryAmounts is each account's net debit in the entry keyed key.
func entryAmounts(t *testing.T, w *testkit.World, key string) map[string]int64 {
	t.Helper()
	rows, err := w.Pool.Query(t.Context(), `SELECT l.account_code, sum(l.debit_minor - l.credit_minor)::bigint
		FROM journal_lines l JOIN journal_entries e ON e.id = l.entry_id WHERE e.idempotency_key = $1 GROUP BY 1`, key)
	if err != nil {
		t.Fatal(err)
	}
	defer rows.Close()
	out := map[string]int64{}
	for rows.Next() {
		var code string
		var n int64
		if err := rows.Scan(&code, &n); err != nil {
			t.Fatal(err)
		}
		out[code] = n
	}
	return out
}

func buyoutOf(out map[string]any) map[string]any {
	b, _ := out["buyout"].(map[string]any)
	return b
}

// A work-for-hire lesson buyout (Edwin's audit and WHT spec, 12 Dec 2026, section 4.2 D; phase 27h) is recorded by one
// of Maple's admins and waits for another to approve the bank transfer. Approval capitalises the cost in 1610,
// withholds by the teacher's verified tax profile and records the month's WHT row; the library is then amortised
// over 36 months, Dr 5130, Cr 1615.
func TestAWorkForHireBuyoutIsCapitalisedAndAmortised(t *testing.T) {
	w, _, _ := payWorld(t)
	admin, checker := w.Person("admin", "", 0), w.Person("admin", "", 0)
	t.Cleanup(func() { forgetVideoBuyouts(w, admin) })
	teacher := w.Person("teacher", "", 0)
	verifiedTaxProfile(t, w, teacher)
	body := map[string]any{"teacher_id": teacher, "title": "S2 Chemistry: Acids and Bases", "lessons": 10, "price_per_lesson_ugx": 150_000, "contract_ref": "WFH-2026-014"}
	for _, bad := range []map[string]any{
		{"teacher_id": teacher, "title": "", "lessons": 10, "price_per_lesson_ugx": 150_000, "contract_ref": "WFH-1"},
		{"teacher_id": teacher, "title": "S2", "lessons": 0, "price_per_lesson_ugx": 150_000, "contract_ref": "WFH-1"},
		{"teacher_id": teacher, "title": "S2", "lessons": 10, "price_per_lesson_ugx": 0, "contract_ref": "WFH-1"},
		{"teacher_id": teacher, "title": "S2", "lessons": 10, "price_per_lesson_ugx": 150_000, "contract_ref": ""},
		{"teacher_id": checker, "title": "S2", "lessons": 10, "price_per_lesson_ugx": 150_000, "contract_ref": "WFH-1"},
	} {
		if code, out := w.Call(admin, http.MethodPost, videoBuyoutsPath, bad); code != http.StatusBadRequest {
			t.Errorf("%v: %d %v", bad, code, out)
		}
	}
	code, out := w.Call(admin, http.MethodPost, videoBuyoutsPath, body)
	b := buyoutOf(out)
	if code != http.StatusCreated || b["status"] != "Awaiting 2nd" || b["gross_ugx"].(float64) != 1_500_000 || b["entry_key"] != nil {
		t.Fatalf("a buyout waits for a second admin: %d %v", code, out)
	}
	id := int64(b["id"].(float64))
	step := func(who int64, what string, body any) (int, map[string]any) {
		return w.Call(who, http.MethodPost, fmt.Sprintf("%s%d/%s/", videoBuyoutsPath, id, what), body)
	}
	if code, out := step(admin, "approve", map[string]any{"bank_ref": "STAN-0042"}); code != http.StatusForbidden || out["code"] != "own_request" {
		t.Errorf("approving your own buyout: %d %v", code, out)
	}
	if code, out := step(checker, "approve", map[string]any{"bank_ref": ""}); code != http.StatusBadRequest {
		t.Errorf("approving without the bank transfer's reference: %d %v", code, out)
	}
	code, out = step(checker, "approve", map[string]any{"bank_ref": "STAN-0042"})
	b = buyoutOf(out)
	if code != http.StatusOK || b["status"] != "Paid" || b["wht_ugx"].(float64) != 90_000 || b["net_ugx"].(float64) != 1_410_000 {
		t.Fatalf("a second admin approves the buyout: %d %v", code, out)
	}
	key := b["entry_key"].(string)
	got := entryAmounts(t, w, key)
	if got[ledger.VideoLibrary] != 1_500_000 || got[ledger.WithholdingTax] != -90_000 || got[ledger.OperatingBank] != -1_410_000 || len(got) != 3 {
		t.Errorf("spec D: Dr 1610 1,500,000; Cr 2300 90,000; Cr 1000 1,410,000: %v", got)
	}
	var whtRow int64
	if err := w.Pool.QueryRow(t.Context(), `SELECT wht_ugx FROM wht_ledgers WHERE entry_key = $1 AND teacher_id = $2`, key, teacher).Scan(&whtRow); err != nil || whtRow != 90_000 {
		t.Errorf("the buyout's withholding is on the WHT ledger for the URA return: %d %v", whtRow, err)
	}
	if code, out := step(checker, "approve", map[string]any{"bank_ref": "STAN-0042"}); code != http.StatusConflict {
		t.Errorf("approving a buyout twice: %d %v", code, out)
	}

	// Amortisation, 36 months from the month it was paid (moved to a far-off year so nothing else is in it).
	paid := time.Date(1100+rand.IntN(800), time.January, 15, 0, 0, 0, 0, time.UTC)
	if _, err := w.Pool.Exec(t.Context(), `UPDATE video_buyouts SET paid_on = $2 WHERE id = $1`, id, paid); err != nil {
		t.Fatal(err)
	}
	amortise := func(day time.Time) {
		t.Helper()
		if err := pgx.BeginFunc(t.Context(), w.Pool, func(tx pgx.Tx) error {
			_, err := ledger.AmortiseVideoLibrary(t.Context(), tx, day)
			return err
		}); err != nil {
			t.Fatal(err)
		}
	}
	march := paid.AddDate(0, 2, -5)
	amortise(march)
	amortise(march) // again the same month: nothing more
	var months int
	var credited int64
	if err := w.Pool.QueryRow(t.Context(), `SELECT amortised_months, (SELECT COALESCE(sum(l.credit_minor - l.debit_minor), 0)::bigint
		FROM journal_lines l JOIN journal_entries e ON e.id = l.entry_id
		WHERE e.idempotency_key LIKE 'amort:video:' || $1::bigint || ':%' AND l.account_code = '1615') FROM video_buyouts WHERE id = $1::bigint`, id).Scan(&months, &credited); err != nil ||
		months != 3 || credited != 125_001 {
		t.Errorf("January to March is three shares, 41,667 each (the odd shillings first): %d months, %d credited to 1615, %v", months, credited, err)
	}
	code, list := w.Call(checker, http.MethodGet, videoBuyoutsPath, nil)
	found := false
	for _, x := range list["buyouts"].([]any) {
		if x := x.(map[string]any); int64(x["id"].(float64)) == id {
			found = x["amortised_ugx"].(float64) == 125_001 && x["book_value_ugx"].(float64) == 1_374_999 && x["months_amortised"].(float64) == 3
		}
	}
	if code != http.StatusOK || !found {
		t.Errorf("the register shows cost, amortisation and book value: %d %v", code, list)
	}

	// Another admin may turn a buyout down; it then pays nothing.
	code, out = w.Call(admin, http.MethodPost, videoBuyoutsPath, body)
	if code != http.StatusCreated {
		t.Fatalf("a second buyout: %d %v", code, out)
	}
	id = int64(buyoutOf(out)["id"].(float64))
	if code, out := step(checker, "reject", nil); code != http.StatusOK || buyoutOf(out)["status"] != "Rejected" {
		t.Errorf("a second admin turns the buyout down: %d %v", code, out)
	}
	if _, err := w.Pool.Exec(t.Context(), `UPDATE video_buyouts SET decided_by = recorded_by WHERE id = $1`, id); err == nil {
		t.Error("the database lets the recorder decide their own buyout")
	}
}

// A teacher without a verified tax profile can't be paid for a buyout.
func TestABuyoutWaitsForTheTeachersTaxProfile(t *testing.T) {
	w, _, _ := payWorld(t)
	admin, checker := w.Person("admin", "", 0), w.Person("admin", "", 0)
	t.Cleanup(func() { forgetVideoBuyouts(w, admin) })
	teacher := w.Person("teacher", "", 0)
	code, out := w.Call(admin, http.MethodPost, videoBuyoutsPath, map[string]any{"teacher_id": teacher, "title": "P7 Science", "lessons": 4,
		"price_per_lesson_ugx": 100_000, "contract_ref": "WFH-2026-015"})
	if code != http.StatusCreated {
		t.Fatalf("recording the buyout: %d %v", code, out)
	}
	id := int64(buyoutOf(out)["id"].(float64))
	if code, out := w.Call(checker, http.MethodPost, fmt.Sprintf("%s%d/approve/", videoBuyoutsPath, id), map[string]any{"bank_ref": "STAN-0043"}); code != http.StatusConflict ||
		out["code"] != "tax_profile" {
		t.Errorf("paying a teacher with no verified tax profile: %d %v", code, out)
	}
}
