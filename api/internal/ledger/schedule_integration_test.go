package ledger

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
)

func (b book) tx(fn func(tx pgx.Tx) error) error {
	return pgx.BeginFunc(context.Background(), b.pool, fn)
}

func (b book) record(p SubscriptionPayment) error {
	p.Key = b.prefix + p.Key
	if p.Date.IsZero() {
		p.Date = b.month.AddDate(0, 0, 4)
	}
	return b.tx(func(tx pgx.Tx) error { return RecordSubscription(context.Background(), tx, p) })
}

func (b book) recognize(asOf time.Time) int {
	b.t.Helper()
	var n int
	err := b.tx(func(tx pgx.Tx) error {
		var err error
		n, err = Recognize(context.Background(), tx, asOf, b.prefix)
		return err
	})
	if err != nil {
		b.t.Fatal(err)
	}
	return n
}

func TestTheDatedPolicyAppliesFromItsDate(t *testing.T) {
	b := newBook(t)
	ctx := context.Background()
	from := b.month.AddDate(0, 1, 0)
	err := b.tx(func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, `INSERT INTO ledger_policy (effective_from, momo_fee_bp, card_fee_bp, app_store_sbp_bp, app_store_standard_bp,
			async_pool_bp, live_pool_bp, tutor_share_bp) VALUES ($1, 250, 480, 1500, 3000, 2000, 1500, 8000)`, from)
		return err
	})
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _, _ = b.pool.Exec(ctx, `DELETE FROM ledger_policy WHERE effective_from = $1`, from) })
	var before, after Policy
	err = b.tx(func(tx pgx.Tx) error {
		var err error
		if before, err = PolicyAt(ctx, tx, from.AddDate(0, 0, -1)); err != nil {
			return err
		}
		after, err = PolicyAt(ctx, tx, from)
		return err
	})
	if err != nil {
		t.Fatal(err)
	}
	if before.MoMoFeeBP == 250 || after.MoMoFeeBP != 250 || after.AsyncPoolBP != 2000 || after.TutorShareBP != 8000 {
		t.Errorf("before %+v, after %+v", before, after)
	}
}

func TestAMonthlySubscriptionEarnsAtOnceAndATermlyPassMonthByMonth(t *testing.T) {
	b := newBook(t)
	if err := b.record(SubscriptionPayment{Key: "sub:1:pay-1", Stream: B2CMarketplace, Gross: 125_000, Method: "mtn_momo", Months: 1}); err != nil {
		t.Fatal(err)
	}
	if got := b.balance(B2CRevenue, nil); got != -125_000 {
		t.Errorf("a monthly payment is revenue at once: %d", got)
	}
	if got := b.balance(AsyncPool, nil); got != -30_313 {
		t.Errorf("and accrues the async pool: %d", got)
	}

	if err := b.record(SubscriptionPayment{Key: "sub:2:pay-1", Stream: B2CMarketplace, Gross: 320_000, Method: "mtn_momo", Months: 3}); err != nil {
		t.Fatal(err)
	}
	// The payment month is recognized with the payment; the rest wait for the recognition run.
	if got := b.balance(DeferredB2C, nil); got != -(320_000 - 106_667) {
		t.Errorf("two months stay deferred: %d", got)
	}
	if got := b.balance(PrepaidGatewayFees, nil); got != 9_600-3_200 {
		t.Errorf("two months' fees stay prepaid: %d", got)
	}
	if got := b.balance(AsyncPool, nil); got != -(30_313 + 25_867) {
		t.Errorf("only the earned month reaches the pool: %d", got)
	}

	if n := b.recognize(b.month.AddDate(0, 1, 2)); n != 1 {
		t.Errorf("the next month's run earns one month: %d", n)
	}
	if n := b.recognize(b.month.AddDate(0, 1, 20)); n != 0 {
		t.Errorf("running again earns nothing more: %d", n)
	}
	if n := b.recognize(b.month.AddDate(0, 5, 0)); n != 1 {
		t.Errorf("the last month, then nothing: %d", n)
	}
	if got := b.balance(DeferredB2C, nil); got != 0 {
		t.Errorf("the whole pass is earned: %d", got)
	}
	if got := b.balance(PrepaidGatewayFees, nil); got != 0 {
		t.Errorf("the whole fee is expensed: %d", got)
	}
	if got := b.balance(B2CRevenue, nil); got != -(125_000 + 320_000) {
		t.Errorf("revenue: %d", got)
	}

	if err := b.record(SubscriptionPayment{Key: "sub:2:pay-1", Stream: B2CMarketplace, Gross: 320_000, Method: "mtn_momo", Months: 3}); err != nil {
		t.Errorf("a repeated webhook changes nothing: %v", err)
	}
	if got := b.balance(B2CRevenue, nil); got != -(125_000 + 320_000) {
		t.Errorf("revenue after a repeat: %d", got)
	}
}

func TestASchoolsSubscriptionIsB2BAndNeverFeedsThePools(t *testing.T) {
	b := newBook(t)
	if err := b.record(SubscriptionPayment{Key: "sub:3:pay-1", Stream: B2BInstitutional, Gross: 1_200_000, Method: "bank", Months: 4}); err != nil {
		t.Fatal(err)
	}
	b.recognize(b.month.AddDate(0, 6, 0))
	if got := b.balance(B2BRevenue, nil); got != -1_200_000 {
		t.Errorf("all four months earned as B2B revenue: %d", got)
	}
	if got := b.balance(OperatingBank, nil); got != 1_200_000 {
		t.Errorf("a bank payment carries no gateway fee: %d", got)
	}
	for _, account := range []string{AsyncPool, LivePool, AsyncCOGS, LiveCOGS, B2CRevenue} {
		if got := b.balance(account, nil); got != 0 {
			t.Errorf("%s untouched: %d", account, got)
		}
	}
	if err := b.record(SubscriptionPayment{Key: "sub:3:pay-2", Stream: AddonTutoring, Gross: 1, Method: "bank", Months: 1}); !errors.Is(err, ErrInvalid) {
		t.Errorf("a subscription is B2C or B2B: %v", err)
	}
	if err := b.record(SubscriptionPayment{Key: "sub:3:pay-3", Stream: B2CMarketplace, Gross: 1_000, Method: "cheque", Months: 1}); !errors.Is(err, ErrInvalid) {
		t.Errorf("an unknown method is refused: %v", err)
	}
}

func TestAMidTermRefundReversesOnlyTheUnearnedPart(t *testing.T) {
	b := newBook(t)
	if err := b.record(SubscriptionPayment{Key: "sub:4:pay-1", Stream: B2CMarketplace, Gross: 320_000, Method: "mtn_momo", Months: 3}); err != nil {
		t.Fatal(err)
	}
	b.recognize(b.month.AddDate(0, 1, 1))
	poolBefore := b.balance(AsyncPool, nil)
	var refunded int64
	err := b.tx(func(tx pgx.Tx) error {
		var err error
		refunded, err = RefundUnearned(context.Background(), tx, b.prefix+"sub:4:pay-1", b.prefix+"refund:sub-4", b.month.AddDate(0, 1, 10))
		return err
	})
	if err != nil {
		t.Fatal(err)
	}
	if refunded != 106_666 {
		t.Errorf("the unearned third month is refunded: %d", refunded)
	}
	if got := b.balance(DeferredB2C, nil); got != 0 {
		t.Errorf("nothing stays deferred: %d", got)
	}
	if got := b.balance(PrepaidGatewayFees, nil); got != 0 {
		t.Errorf("the unamortized fee is written off: %d", got)
	}
	if got := b.balance(GatewayFees, nil); got != 9_600 {
		t.Errorf("the whole fee ends as an expense: %d", got)
	}
	if got := b.balance(AsyncPool, nil); got != poolBefore {
		t.Errorf("earned pool shares are never clawed back: %d, was %d", got, poolBefore)
	}
	if n := b.recognize(b.month.AddDate(0, 6, 0)); n != 0 {
		t.Errorf("a refunded pass earns nothing more: %d", n)
	}
	err = b.tx(func(tx pgx.Tx) error {
		_, err := RefundUnearned(context.Background(), tx, b.prefix+"sub:4:pay-1", b.prefix+"refund:sub-4b", b.month.AddDate(0, 1, 11))
		return err
	})
	if !errors.Is(err, ErrAlreadyReversed) {
		t.Errorf("a pass is refunded once: %v", err)
	}
}
