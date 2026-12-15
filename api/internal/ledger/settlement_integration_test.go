package ledger

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
)

func (b book) settle(month time.Time, w Weights) (PoolSettlement, error) {
	var out PoolSettlement
	err := b.tx(func(tx pgx.Tx) error {
		var err error
		out, err = Settle(context.Background(), tx, month, w, b.prefix)
		return err
	})
	return out, err
}

func TestAllocationIsFloorProRataAndNeverExceedsThePool(t *testing.T) {
	got, err := allocate(30_313, map[int64]int64{1: 3, 2: 1})
	if err != nil || got[1] != 22_734 || got[2] != 7_578 {
		t.Errorf("30,313 by 3:1: %v %v", got, err)
	}
	if got, _ := allocate(1_000, map[int64]int64{}); len(got) != 0 {
		t.Errorf("no weights, nothing allocated: %v", got)
	}
	if got, _ := allocate(1_000, map[int64]int64{1: 0, 2: 5}); got[1] != 0 || got[2] != 1_000 {
		t.Errorf("a zero weight earns nothing: %v", got)
	}
	big := map[int64]int64{1: 9_000_000_000, 2: 7, 3: 1_234_567_891}
	got, err = allocate(9_000_000_000_000, big)
	var sum int64
	for _, n := range got {
		sum += n
	}
	if err != nil || sum > 9_000_000_000_000 || 9_000_000_000_000-sum >= 3 {
		t.Errorf("large pools and weights don't overflow: %v %d %v", got, sum, err)
	}
	if _, err := allocate(1_000, map[int64]int64{1: -1}); !errors.Is(err, ErrInvalid) {
		t.Errorf("a negative weight is refused: %v", err)
	}
	if _, err := allocate(1_000, map[int64]int64{0: 1}); !errors.Is(err, ErrInvalid) {
		t.Errorf("a teacher id is positive: %v", err)
	}
}

func TestMonthEndSettlementPaysOutThePoolsAndRollsTheRemainderForward(t *testing.T) {
	b := newBook(t)
	if err := b.record(SubscriptionPayment{Key: "sub:9:pay-1", Stream: B2CMarketplace, Gross: 125_000, Method: "mtn_momo", Months: 1}); err != nil {
		t.Fatal(err)
	}
	w := Weights{Async: map[int64]int64{501: 3, 502: 1}, Live: map[int64]int64{501: 1, 502: 2}}
	s, err := b.settle(b.month, w)
	if err != nil {
		t.Fatal(err)
	}
	if s.AsyncPool != 30_313 || s.LivePool != 18_188 || s.Async != 30_312 || s.Live != 18_187 {
		t.Errorf("the settlement: %+v", s)
	}
	teacher := func(id int64) *Entity { return &Entity{Kind: EntityTeacher, ID: id} }
	if got := b.balance(TeacherPayable, teacher(501)); got != -(22_734 + 6_062) {
		t.Errorf("teacher 501 is owed: %d", got)
	}
	if got := b.balance(TeacherPayable, teacher(502)); got != -(7_578 + 12_125) {
		t.Errorf("teacher 502 is owed: %d", got)
	}
	if got := b.balance(AsyncPool, nil); got != -1 {
		t.Errorf("the async remainder rolls forward: %d", got)
	}
	if got := b.balance(LivePool, nil); got != -1 {
		t.Errorf("the live remainder rolls forward: %d", got)
	}

	ctx := context.Background()
	var status PeriodStatus
	if err := b.pool.QueryRow(ctx, `SELECT status FROM accounting_periods WHERE period_start = $1`, b.month).Scan(&status); err != nil || status != PeriodClosing {
		t.Errorf("the settled month is closing until the controls pass: %s %v", status, err)
	}
	if _, err := b.post(subscription("momo:late")); !errors.Is(err, ErrPeriodLocked) {
		t.Errorf("a closing month takes nothing more: %v", err)
	}
	again, err := b.settle(b.month, Weights{Async: map[int64]int64{501: 1}})
	if !errors.Is(err, ErrAlreadySettled) || again.EntryID != s.EntryID {
		t.Errorf("a month is settled once: %+v %v", again, err)
	}
	if got := b.balance(TeacherPayable, teacher(501)); got != -(22_734 + 6_062) {
		t.Errorf("nothing more is paid: %d", got)
	}

	// The next month's pool starts from the remainder.
	next := b.month.AddDate(0, 1, 0)
	late := subscription("momo:next")
	late.Date = next.AddDate(0, 0, 3)
	if _, err := b.post(late); err != nil {
		t.Fatal(err)
	}
	if _, err := b.post(DefaultPolicy.poolAccrual("momo:next", late.Date, 121_250)); err != nil {
		t.Fatal(err)
	}
	s2, err := b.settle(next, Weights{Async: map[int64]int64{502: 1}, Live: map[int64]int64{502: 1}})
	if err != nil || s2.AsyncPool != 30_314 || s2.LivePool != 18_189 || s2.Async != 30_314 || s2.Live != 18_189 {
		t.Errorf("the next month pays out the remainder too: %+v %v", s2, err)
	}
}

func TestAMonthWithNoWeightsKeepsItsPool(t *testing.T) {
	b := newBook(t)
	if err := b.record(SubscriptionPayment{Key: "sub:10:pay-1", Stream: B2CMarketplace, Gross: 125_000, Method: "mtn_momo", Months: 1}); err != nil {
		t.Fatal(err)
	}
	s, err := b.settle(b.month, Weights{})
	if err != nil || s.Async != 0 || s.Live != 0 {
		t.Errorf("no engagement, nothing allocated: %+v %v", s, err)
	}
	if got := b.balance(AsyncPool, nil); got != -30_313 {
		t.Errorf("the whole pool rolls forward: %d", got)
	}
}
