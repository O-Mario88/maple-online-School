package ledger

import (
	"context"
	"errors"
	"testing"

	"github.com/jackc/pgx/v5"
)

func (b book) topUp(holder int64, key string, gross int64, method string) (Wallet, error) {
	var out Wallet
	err := pgx.BeginFunc(context.Background(), b.pool, func(tx pgx.Tx) error {
		var err error
		out, err = TopUpWallet(context.Background(), tx, TopUp{Key: b.prefix + key, Holder: holder, Date: b.month.AddDate(0, 0, 2), Gross: gross, Method: method})
		return err
	})
	return out, err
}

func (b book) spend(holder int64, key string, product Product, amount int64, months int) (Wallet, error) {
	var out Wallet
	err := pgx.BeginFunc(context.Background(), b.pool, func(tx pgx.Tx) error {
		var err error
		out, err = SpendWallet(context.Background(), tx, Spend{Key: b.prefix + key, Holder: holder, Date: b.month.AddDate(0, 0, 5),
			Product: product, Amount: amount, Months: months})
		return err
	})
	return out, err
}

func (b book) wallet(holder int64) Wallet {
	b.t.Helper()
	var w Wallet
	err := b.pool.QueryRow(context.Background(), `SELECT balance_ugx, deferred_fee_ugx FROM wallet_accounts WHERE holder_id = $1`, holder).
		Scan(&w.Balance, &w.DeferredFee)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		b.t.Fatal(err)
	}
	return w
}

// Flow 1 and Flow 2 of Edwin's wallet specification, to the shilling.
func TestWalletTopUpsCarryTheirFeeAndSpendingReleasesItProRata(t *testing.T) {
	b := newBook(t)
	parent := b.w.Person("parent", "", 0)
	holder := &Entity{Kind: EntityParent, ID: parent}
	if _, err := b.topUp(parent, "momo:a", 200_000, "mtn_momo"); err != nil {
		t.Fatal(err)
	}
	w, err := b.topUp(parent, "card:b", 120_000, "card")
	if err != nil || w != (Wallet{Balance: 320_000, DeferredFee: 11_760}) {
		t.Fatalf("after two top-ups: %+v %v", w, err)
	}
	if w, err := b.topUp(parent, "card:b", 120_000, "card"); err != nil || w.Balance != 320_000 {
		t.Errorf("a top-up is recorded once: %+v %v", w, err)
	}
	for account, want := range map[string]int64{MobileMoneyClearing: 194_000, CardClearing: 114_240, DeferredWalletFees: 11_760} {
		if got := b.balance(account, nil); got != want {
			t.Errorf("%s after the top-ups: %d, want %d", account, got, want)
		}
	}
	if got := b.balance(WalletLiability, holder); got != -320_000 {
		t.Errorf("the parent's 2005 balance: %d", got)
	}
	var streams int
	_ = b.pool.QueryRow(context.Background(), `SELECT count(*) FROM journal_entries WHERE idempotency_key LIKE $1 || '%' AND revenue_stream = 'WALLET_TREASURY'`, b.prefix).Scan(&streams)
	if streams != 2 {
		t.Errorf("top-ups are wallet treasury entries: %d", streams)
	}

	w, err = b.spend(parent, "spend:1", ProductMonthly, 125_000, 1)
	if err != nil || w != (Wallet{Balance: 195_000, DeferredFee: 7_166}) {
		t.Fatalf("after the monthly plan: %+v %v", w, err)
	}
	for account, want := range map[string]int64{B2CRevenue: -125_000, GatewayFees: 4_594, AsyncPool: -30_102, LivePool: -18_061, DeferredWalletFees: 7_166} {
		if got := b.balance(account, nil); got != want {
			t.Errorf("%s after the spend: %d, want %d", account, got, want)
		}
	}
	if got := b.balance(WalletLiability, holder); got != -195_000 {
		t.Errorf("2005 matches the wallet: %d", got)
	}
}

// Flow 3: a Termly Pass bought with Study Credits is deferred, its fee held as a prepayment, and earned by month.
func TestATermlyPassBoughtWithStudyCreditsIsEarnedMonthByMonth(t *testing.T) {
	b := newBook(t)
	parent := b.w.Person("parent", "", 0)
	if _, err := b.topUp(parent, "momo:t", 320_000, "mtn_momo"); err != nil {
		t.Fatal(err)
	}
	w, err := b.spend(parent, "spend:termly", ProductTermly, 320_000, 3)
	if err != nil || w != (Wallet{}) {
		t.Fatalf("the whole wallet spent: %+v %v", w, err)
	}
	for account, want := range map[string]int64{
		DeferredB2C: -213_333, B2CRevenue: -106_667, PrepaidGatewayFees: 6_400, GatewayFees: 3_200, DeferredWalletFees: 0,
		AsyncPool: -25_867, LivePool: -15_520,
	} {
		if got := b.balance(account, nil); got != want {
			t.Errorf("%s after month 1: %d, want %d", account, got, want)
		}
	}
	if n := b.recognize(b.month.AddDate(0, 2, 3)); n != 2 {
		t.Fatalf("months 2 and 3: %d", n)
	}
	for account, want := range map[string]int64{DeferredB2C: 0, B2CRevenue: -320_000, PrepaidGatewayFees: 0, GatewayFees: 9_600, AsyncPool: -77_601, LivePool: -46_560} {
		if got := b.balance(account, nil); got != want {
			t.Errorf("%s after the term: %d, want %d", account, got, want)
		}
	}
}

func TestStudyCreditsAreFencedAndCapped(t *testing.T) {
	b := newBook(t)
	parent := b.w.Person("parent", "", 0)
	if _, err := b.topUp(parent, "momo:1", 100_000, "mtn_momo"); err != nil {
		t.Fatal(err)
	}
	if _, err := b.spend(parent, "spend:tutor", ProductTutoring, 40_000, 1); !errors.Is(err, ErrClosedLoopWalletViolation) {
		t.Errorf("tutoring is never paid from the wallet: %v", err)
	}
	if _, err := b.spend(parent, "spend:big", ProductBootcamp, 100_001, 1); !errors.Is(err, ErrWalletShort) {
		t.Errorf("more than the balance: %v", err)
	}
	if w := b.wallet(parent); w != (Wallet{Balance: 100_000, DeferredFee: 3_000}) {
		t.Errorf("refused spends change nothing: %+v", w)
	}
	if _, err := b.topUp(parent, "momo:2", 400_001, "mtn_momo"); !errors.Is(err, ErrWalletCap) {
		t.Errorf("a balance over UGX 500,000: %v", err)
	}
	if _, err := b.topUp(parent, "momo:3", 400_000, "mtn_momo"); err != nil {
		t.Fatalf("up to the cap: %v", err)
	}
	if _, err := b.spend(parent, "spend:camp", ProductBootcamp, 500_000, 1); err != nil {
		t.Fatalf("a bootcamp: %v", err)
	}
	if _, err := b.topUp(parent, "momo:4", 400_000, "mtn_momo"); err != nil {
		t.Fatalf("900,000 in 30 days: %v", err)
	}
	if _, err := b.spend(parent, "spend:camp2", ProductBootcamp, 400_000, 1); err != nil {
		t.Fatalf("another bootcamp: %v", err)
	}
	if _, err := b.topUp(parent, "momo:5", 100_001, "mtn_momo"); !errors.Is(err, ErrTopUpVelocity) {
		t.Errorf("over UGX 1,000,000 in 30 days: %v", err)
	}
	if got := b.balance(WalletLiability, &Entity{Kind: EntityParent, ID: parent}); got != 0 {
		t.Errorf("2005 matches the wallet after refusals: %d", got)
	}
}

func (b book) refund(holder int64, key string, amount int64) (Wallet, error) {
	var out Wallet
	err := pgx.BeginFunc(context.Background(), b.pool, func(tx pgx.Tx) error {
		var err error
		out, err = RefundWallet(context.Background(), tx, Refund{Key: b.prefix + key, Holder: holder, Date: b.month.AddDate(0, 0, 12), Amount: amount})
		return err
	})
	return out, err
}

// Flow 7, Option A: unspent credits go back in full and Maple absorbs their embedded fee.
func TestUnspentStudyCreditsAreRefundedInFullWithMapleAbsorbingTheFee(t *testing.T) {
	b := newBook(t)
	parent := b.w.Person("parent", "", 0)
	if _, err := b.topUp(parent, "momo:1", 100_000, "mtn_momo"); err != nil {
		t.Fatal(err)
	}
	if _, err := b.refund(parent, "refund:big", 100_001); !errors.Is(err, ErrWalletShort) {
		t.Errorf("more than the balance: %v", err)
	}
	if _, err := b.refund(parent, "refund:none", 0); !errors.Is(err, ErrInvalid) {
		t.Errorf("nothing to refund: %v", err)
	}
	for range 2 {
		w, err := b.refund(parent, "refund:1", 100_000)
		if err != nil || w != (Wallet{}) {
			t.Fatalf("the refund: %+v %v", w, err)
		}
	}
	for _, c := range []struct {
		account string
		entity  *Entity
		want    int64
	}{
		{WalletLiability, &Entity{Kind: EntityParent, ID: parent}, 0},
		{DeferredWalletFees, nil, 0},
		{RefundLoss, nil, 3_000},
	} {
		if got := b.balance(c.account, c.entity); got != c.want {
			t.Errorf("%s: %d, want %d", c.account, got, c.want)
		}
	}
	if got := b.balance(SegregatedWallet, nil); got != -100_000 {
		t.Errorf("1005 pays the 100,000 back: %d", got)
	}
}
