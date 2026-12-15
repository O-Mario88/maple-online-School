package ledger

import (
	"context"
	"slices"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
)

func (b book) controls(asOf time.Time) Controls {
	b.t.Helper()
	var out Controls
	err := b.tx(func(tx pgx.Tx) error {
		var err error
		out, err = CheckControls(context.Background(), tx, asOf, b.prefix)
		return err
	})
	if err != nil {
		b.t.Fatal(err)
	}
	return out
}

func failed(c Controls) []string {
	var out []string
	for _, r := range c.Results {
		if !r.Passed {
			out = append(out, r.Name)
		}
	}
	slices.Sort(out)
	return out
}

// Flow 1, the provider settling the wallet top-up into the segregated bank, Flow 2 and the daily sweep, after which
// every control passes.
func TestTheDailyControlsPassOnceTheWalletIsSweptOneToOne(t *testing.T) {
	b := newBook(t)
	parent := b.w.Person("parent", "", 0)
	if _, err := b.topUp(parent, "momo:c", 200_000, "mtn_momo"); err != nil {
		t.Fatal(err)
	}
	if _, err := b.spend(parent, "spend:c", ProductMonthly, 125_000, 1); err != nil {
		t.Fatal(err)
	}
	day := b.month.AddDate(0, 0, 6)
	c := b.controls(day.Add(6 * time.Hour))
	if c.Sweep != -119_000 {
		t.Errorf("75,000 is owed and 194,000 will arrive, so 119,000 is released: %d", c.Sweep)
	}
	if got := failed(c); !slices.Equal(got, []string{ControlClearing, ControlTrust}) || !c.FreezePayouts {
		t.Errorf("before the money settles, the trust match and the clearing age fail and payouts freeze: %v %+v", got, c)
	}

	if _, err := b.post(ClearingSettled("settle:momo:c", day, MobileMoneyClearing, 194_000, WalletTreasury)); err != nil {
		t.Fatal(err)
	}
	if _, err := b.post(TreasurySweep("sweep:c", day, c.Sweep)); err != nil {
		t.Fatal(err)
	}
	c = b.controls(day.Add(6 * time.Hour))
	if got := failed(c); len(got) != 0 || c.FreezePayouts || c.Sweep != 0 {
		t.Errorf("after the sweep every control passes: %v %+v", got, c)
	}
	if got := b.balance(SegregatedWallet, nil); got != 75_000 {
		t.Errorf("the segregated bank holds exactly what parents are owed: %d", got)
	}
	if c.Margin < 0.399 || c.Margin > 0.401 {
		t.Errorf("the teacher pools are 40%% of net B2C revenue: %f", c.Margin)
	}
}

func TestMoneyLeftInClearingForTwoDaysFailsTheControls(t *testing.T) {
	b := newBook(t)
	if _, err := b.post(subscription("momo:stale")); err != nil {
		t.Fatal(err)
	}
	if _, err := b.post(DefaultPolicy.poolAccrual("momo:stale", b.month.AddDate(0, 0, 4), 121_250)); err != nil {
		t.Fatal(err)
	}
	if got := failed(b.controls(b.month.AddDate(0, 0, 5).Add(6 * time.Hour))); len(got) != 0 {
		t.Errorf("a day later the payment may still settle: %v", got)
	}
	c := b.controls(b.month.AddDate(0, 0, 7).Add(6 * time.Hour))
	if got := failed(c); !slices.Equal(got, []string{ControlClearing}) || !c.FreezePayouts {
		t.Errorf("three days later it is stale: %v %+v", got, c)
	}
}

func TestTeacherPoolsAboveFortyPercentFailTheControls(t *testing.T) {
	b := newBook(t)
	if _, err := b.post(subscription("momo:m")); err != nil {
		t.Fatal(err)
	}
	if _, err := b.post(DefaultPolicy.poolAccrual("momo:m", b.month.AddDate(0, 0, 4), 130_000)); err != nil {
		t.Fatal(err)
	}
	if _, err := b.post(ClearingSettled("settle:momo:m", b.month.AddDate(0, 0, 5), MobileMoneyClearing, 121_250, B2CMarketplace)); err != nil {
		t.Fatal(err)
	}
	c := b.controls(b.month.AddDate(0, 0, 6).Add(6 * time.Hour))
	if got := failed(c); !slices.Equal(got, []string{ControlMargin}) || !c.FreezePayouts {
		t.Errorf("pools on more than the net: %v %+v", got, c)
	}
}

// A settled month closes once a day's controls pass; a failed control freezes payouts and keeps the next settled
// month closing.
func TestPassingControlsCloseTheSettledMonthAndFailingOnesFreezePayouts(t *testing.T) {
	b := newBook(t)
	ctx := context.Background()
	if _, err := b.settle(b.month, Weights{}); err != nil {
		t.Fatal(err)
	}
	status := func(month time.Time) PeriodStatus {
		var s PeriodStatus
		_ = b.pool.QueryRow(ctx, `SELECT status FROM accounting_periods WHERE period_start = $1`, month).Scan(&s)
		return s
	}
	day := b.month.AddDate(0, 1, 2)
	pass := Controls{Results: []ControlResult{{Name: ControlTrust, Passed: true}, {Name: ControlRefunds, Passed: false}}}
	var frozen bool
	err := b.tx(func(tx pgx.Tx) error {
		if _, err := RecordControls(ctx, tx, day, pass); err != nil {
			return err
		}
		var err error
		frozen, err = PayoutsFrozen(ctx, tx)
		return err
	})
	if err != nil || frozen || status(b.month) != PeriodClosed {
		t.Errorf("a refund flag alone freezes nothing, and the settled month closes: %v %v %s", frozen, err, status(b.month))
	}

	next := b.month.AddDate(0, 1, 0)
	if _, err := b.settle(next, Weights{}); err != nil {
		t.Fatal(err)
	}
	fail := Controls{FreezePayouts: true, Results: []ControlResult{{Name: ControlTrust, Passed: false, Variance: 500}}}
	err = b.tx(func(tx pgx.Tx) error {
		if _, err := RecordControls(ctx, tx, day.AddDate(0, 1, 0), fail); err != nil {
			return err
		}
		var err error
		frozen, err = PayoutsFrozen(ctx, tx)
		return err
	})
	if err != nil || !frozen || status(next) != PeriodClosing {
		t.Errorf("a failed trust match freezes payouts and the month stays closing: %v %v %s", frozen, err, status(next))
	}
}

func TestTheControlsRunAt6AMKampalaTime(t *testing.T) {
	eat := time.FixedZone("EAT", 3*60*60)
	if day, due := ControlsDay(time.Date(2027, 3, 4, 5, 59, 0, 0, eat)); due || day.Format("2006-01-02") != "2027-03-04" {
		t.Errorf("before 06:00: %v %v", day, due)
	}
	if day, due := ControlsDay(time.Date(2027, 3, 4, 3, 0, 0, 0, time.UTC)); !due || day.Format("2006-01-02") != "2027-03-04" {
		t.Errorf("06:00 in Kampala: %v %v", day, due)
	}
}
