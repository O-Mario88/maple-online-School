package books_test

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/ledger"
	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

const treasuryPath = "/api/v1/command/treasury/"

// treasuryRef is a reference only this test uses; its ledger entries and wallet are removed after it.
func treasuryRef(t *testing.T, w *testkit.World, holders ...int64) string {
	t.Helper()
	b := make([]byte, 4)
	_, _ = rand.Read(b)
	ref := "TST-" + strings.ToUpper(hex.EncodeToString(b))
	t.Cleanup(func() {
		ctx := context.Background()
		err := pgx.BeginFunc(ctx, w.Pool, func(tx pgx.Tx) error {
			if _, err := tx.Exec(ctx, `SELECT set_config('maple.ledger_purge', 'on', true)`); err != nil {
				return err
			}
			for _, q := range []string{
				`DELETE FROM wallet_topups WHERE holder_id = ANY($2) AND $1::text <> ''`,
				`DELETE FROM wallet_accounts WHERE holder_id = ANY($2) AND $1::text <> ''`,
				`DELETE FROM journal_lines WHERE entry_id IN (SELECT id FROM journal_entries WHERE strpos(idempotency_key, $1) > 0) AND $2::bigint[] IS NOT NULL`,
				`DELETE FROM journal_entries WHERE strpos(idempotency_key, $1) > 0 AND $2::bigint[] IS NOT NULL`,
			} {
				if _, err := tx.Exec(ctx, q, ref, holders); err != nil {
					return err
				}
			}
			return nil
		})
		if err != nil {
			t.Errorf("remove the test's treasury entries: %v", err)
		}
	})
	return ref
}

func TestMaplesAdminsRecordProviderSettlementsAndTheDailySweep(t *testing.T) {
	w, _, _ := payWorld(t)
	admin := w.Person("admin", "", 0)
	parent := w.Person("parent", "", 0)
	ref := treasuryRef(t, w, parent)
	ctx := context.Background()
	if err := pgx.BeginFunc(ctx, w.Pool, func(tx pgx.Tx) error {
		_, err := ledger.TopUpWallet(ctx, tx, ledger.TopUp{Key: "wallet:" + ref, Holder: parent, Date: time.Now(), Gross: 200_000, Method: "mtn_momo"})
		return err
	}); err != nil {
		t.Fatal(err)
	}

	code, page := w.Call(admin, http.MethodGet, treasuryPath, nil)
	if code != http.StatusOK || page["controls"] == nil {
		t.Fatalf("the treasury page: %d %v", code, page)
	}

	settle := func(body map[string]any) (int, map[string]any) {
		return w.Call(admin, http.MethodPost, treasuryPath+"settlements/", body)
	}
	for _, bad := range []map[string]any{
		{"reference": ref, "method": "cash", "account": "wallet", "amount_ugx": 1},
		{"reference": ref, "method": "mtn_momo", "account": "savings", "amount_ugx": 1},
		{"reference": ref, "method": "mtn_momo", "account": "wallet", "amount_ugx": 0},
		{"reference": "x", "method": "mtn_momo", "account": "wallet", "amount_ugx": 1},
		{"reference": ref, "method": "mtn_momo", "account": "wallet", "amount_ugx": 1_000_000_000_000},
	} {
		if code, out := settle(bad); code != http.StatusBadRequest {
			t.Errorf("%v: want 400, got %d %v", bad, code, out)
		}
	}
	if code, out := settle(map[string]any{"reference": ref, "method": "mtn_momo", "account": "wallet", "amount_ugx": 194_000}); code != http.StatusCreated {
		t.Fatalf("the provider's settlement: %d %v", code, out)
	}
	if code, out := settle(map[string]any{"reference": ref, "method": "mtn_momo", "account": "wallet", "amount_ugx": 194_000}); code != http.StatusConflict {
		t.Errorf("a settlement is recorded once: %d %v", code, out)
	}
	var segregated int64
	if err := w.Pool.QueryRow(ctx, `SELECT COALESCE(sum(l.debit_minor - l.credit_minor), 0)::bigint FROM journal_lines l
		JOIN journal_entries e ON e.id = l.entry_id WHERE l.account_code = '1005' AND strpos(e.idempotency_key, $1) > 0`, ref).Scan(&segregated); err != nil || segregated != 194_000 {
		t.Errorf("the wallet money is in the segregated bank: %d %v", segregated, err)
	}

	if code, out := w.Call(admin, http.MethodPost, treasuryPath+"sweeps/", map[string]any{"reference": ref, "amount_ugx": 6_000}); code != http.StatusCreated {
		t.Fatalf("the fee cover swept in: %d %v", code, out)
	}
	if err := w.Pool.QueryRow(ctx, `SELECT COALESCE(sum(l.debit_minor - l.credit_minor), 0)::bigint FROM journal_lines l
		JOIN journal_entries e ON e.id = l.entry_id WHERE l.account_code = '1005' AND strpos(e.idempotency_key, $1) > 0`, ref).Scan(&segregated); err != nil || segregated != 200_000 {
		t.Errorf("the segregated bank covers the parent's 200,000: %d %v", segregated, err)
	}
	if code, out := w.Call(admin, http.MethodPost, treasuryPath+"sweeps/", map[string]any{"reference": ref + "B", "amount_ugx": 0}); code != http.StatusBadRequest {
		t.Errorf("an empty sweep: %d %v", code, out)
	}

	teacher := w.Person("teacher", "", 0)
	if code, _ := w.Call(teacher, http.MethodGet, treasuryPath, nil); code != http.StatusForbidden {
		t.Errorf("only Maple's admins see the treasury: %d", code)
	}
}
