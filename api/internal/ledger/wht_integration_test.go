package ledger

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
)

// payWithWHT posts a teacher's payout and its WHT ledger row, as the payout run does.
func (b book) payWithWHT(key string, day time.Time, teacher int64, profile TaxProfile, gross int64) {
	b.t.Helper()
	p := DefaultPolicy
	w := p.WHTFor(profile, gross)
	if _, err := b.post(p.TeacherPayout(key, day, teacher, gross, OperatingBank, w)); err != nil {
		b.t.Fatalf("pay %s: %v", key, err)
	}
	b.inTx(func(tx pgx.Tx) error {
		return RecordWHT(context.Background(), tx, WHTRecord{Key: b.prefix + key, Teacher: teacher, PaidOn: day, Profile: profile, Gross: gross, WHT: w})
	})
}

func (b book) inTx(f func(tx pgx.Tx) error) {
	b.t.Helper()
	if err := pgx.BeginFunc(context.Background(), b.pool, f); err != nil {
		b.t.Fatal(err)
	}
}

// The monthly WHT cycle (Edwin's audit and WHT spec, 12 Dec 2026, section 4.3; phase 27g): once the month is over
// its rows are locked and must equal the month's credits to 2300 and 2305; the URA schedule lists each payee; the
// PRN payment comes out of the tax reserve bank (Dr 2300, Dr 2305, Cr 1008) and is recorded on every row, once.
func TestTheMonthlyWHTCycleLocksFilesAndRemits(t *testing.T) {
	b := newBook(t)
	ctx := context.Background()
	resident, abroad := b.w.Person("teacher", "", 0), b.w.Person("teacher", "", 0)
	day := b.month.AddDate(0, 0, 9)
	b.payWithWHT("payout:a", day, resident, TaxProfile{Class: TaxResident, TIN: "1000000001", RateBP: 600}, 1_500_000)
	b.payWithWHT("payout:c", day, abroad, TaxProfile{Class: TaxNonResident, RateBP: 1500}, 1_500_000)
	next := b.month.AddDate(0, 1, 0)

	b.inTx(func(tx pgx.Tx) error {
		if _, err := LockWHTMonth(ctx, tx, b.month, b.month.AddDate(0, 0, 20)); !errors.Is(err, ErrWHTMonthOpen) {
			t.Errorf("locking a month that isn't over: %v", err)
		}
		if _, err := RemitWHT(ctx, tx, b.month, "PRN-1", next, 0); !errors.Is(err, ErrWHTMonthOpen) {
			t.Errorf("remitting a month that isn't locked: %v", err)
		}
		m, err := LockWHTMonth(ctx, tx, b.month, next)
		if err != nil {
			return err
		}
		if m.Resident != 90_000 || m.NonResident != 225_000 || m.Rows != 2 || m.LockedAt == nil {
			t.Errorf("the locked month: %+v", m)
		}
		rows, err := WHTSchedule(ctx, tx, b.month)
		if err != nil {
			return err
		}
		if len(rows) != 2 || rows[0].Nature != "PROFESSIONAL_FEES" || rows[0].TIN != "1000000001" || rows[0].Residency != "RESIDENT" ||
			rows[1].Nature != "NON_RESIDENT_SERVICES" || rows[1].Amount != 225_000 || rows[1].Base != 1_500_000 || rows[1].RateBP != 1500 {
			t.Errorf("the URA schedule: %+v", rows)
		}
		if _, err := RemitWHT(ctx, tx, b.month, " ", next, 0); !errors.Is(err, ErrWHTPRN) {
			t.Errorf("remitting without a PRN: %v", err)
		}
		m, err = RemitWHT(ctx, tx, b.month, "PRN-2200-0001", next.AddDate(0, 0, 14), 0)
		if err != nil {
			return err
		}
		if m.PRN != "PRN-2200-0001" || m.RemittedAt == nil {
			t.Errorf("the remitted month: %+v", m)
		}
		if _, err := RemitWHT(ctx, tx, b.month, "PRN-again", next.AddDate(0, 0, 15), 0); !errors.Is(err, ErrWHTRemitted) {
			t.Errorf("remitting a month twice: %v", err)
		}
		return nil
	})
	if _, err := b.pool.Exec(ctx, `UPDATE wht_ledgers SET ura_prn = 'changed' WHERE entry_key = $1`, b.prefix+"payout:a"); err == nil {
		t.Error("a remitted row's PRN can be changed")
	}
	for account, want := range map[string]int64{WithholdingTax: 0, WithholdingNonResident: 0, TaxReserveBank: -315_000} {
		var got int64
		if err := b.pool.QueryRow(ctx, `SELECT COALESCE(sum(l.debit_minor - l.credit_minor), 0)::bigint FROM journal_lines l
			JOIN journal_entries e ON e.id = l.entry_id WHERE l.account_code = $1 AND e.entry_date >= $2 AND e.entry_date < $3`,
			account, b.month, next.AddDate(0, 1, 0)).Scan(&got); err != nil {
			t.Fatal(err)
		}
		if got != want {
			t.Errorf("after the remittance %s holds %d, want %d", account, got, want)
		}
	}

	// A credit to 2300 with no WHT ledger row: the month can't be locked until they agree.
	stray := next.AddDate(0, 0, 3)
	if _, err := b.post(DefaultPolicy.TeacherPayout("payout:stray", stray, resident, 1_000_000, OperatingBank,
		DefaultPolicy.WHTFor(TaxProfile{Class: TaxResident}, 1_000_000))); err != nil {
		t.Fatal(err)
	}
	b.inTx(func(tx pgx.Tx) error {
		if _, err := LockWHTMonth(ctx, tx, next, next.AddDate(0, 1, 0)); !errors.Is(err, ErrWHTMismatch) {
			t.Errorf("locking a month whose rows don't match 2300: %v", err)
		}
		return nil
	})
}
