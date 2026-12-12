package ledger

import (
	"context"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"
)

// The daily treasury controls (docs/maple-wallet-ledger-spec.md, section 4; phase 23i), run at 06:00 EAT after the
// providers' T+1 settlements are posted. A failure of controls 2 or 3 freezes automated teacher payouts until it is
// resolved; control 4 only flags.

const (
	ControlSweep    = "sweep"
	ControlTrust    = "trust"
	ControlClearing = "clearing"
	ControlMargin   = "margin"
	ControlLeakage  = "b2b_leakage"
	ControlRefunds  = "refund_abuse"
)

const (
	// clearingAge is how long a payment may wait in Mobile Money or card clearing for its provider to settle it.
	clearingAge = 48 * time.Hour
	// marginLow and marginHigh bound the teacher pools as a share of net B2C revenue.
	marginLow, marginHigh = 0.399, 0.401
	// refundLossBP caps wallet refund losses (5030) at 0.5% of the month's gross top-ups.
	refundLossBP = 50
	// controlsHour is when, each day, the controls run (EAT).
	controlsHour = 6
)

// ControlResult is one control's outcome; Variance is in shillings where the control compares balances.
type ControlResult struct {
	Name     string
	Passed   bool
	Variance int64
	Detail   string
}

// Controls is a day's run: Sweep is the transfer the segregated bank needs (positive from 1000 into 1005, negative
// released from 1005 to 1000) and Margin the pools' share of the month's net B2C revenue.
type Controls struct {
	Sweep         int64
	Margin        float64
	FreezePayouts bool
	Results       []ControlResult
}

// ClearingSettled is a provider settling payments waiting in clearing into the bank: the segregated wallet bank for
// Study Credits top-ups, the operating bank otherwise.
func ClearingSettled(key string, date time.Time, clearing string, amount int64, stream Stream) Entry {
	bank := OperatingBank
	if stream == WalletTreasury {
		bank = SegregatedWallet
	}
	return Entry{Key: key, Stream: stream, Date: date, Description: "Provider settlement", SourceType: "provider_settlement",
		Lines: lines(Line{Account: bank, Debit: amount}, Line{Account: clearing, Credit: amount})}
}

// TreasurySweep is the day's transfer between the operating and segregated banks, posted once it is made.
func TreasurySweep(key string, date time.Time, amount int64) Entry {
	from, to := OperatingBank, SegregatedWallet
	if amount < 0 {
		from, to, amount = SegregatedWallet, OperatingBank, -amount
	}
	return Entry{Key: key, Stream: WalletTreasury, Date: date, Description: "Daily wallet treasury sweep", SourceType: "treasury_sweep",
		Lines: lines(Line{Account: to, Debit: amount}, Line{Account: from, Credit: amount})}
}

// sum is Σ(debit − credit) on the account over entries dated on or before the day, with keys starting with only,
// limited to a stream and dated from a day when they're given.
func sum(ctx context.Context, tx pgx.Tx, account string, through time.Time, only string, stream Stream, from *time.Time) (int64, error) {
	var n int64
	err := tx.QueryRow(ctx, `SELECT COALESCE(sum(l.debit_minor - l.credit_minor), 0)::bigint
		FROM journal_lines l JOIN journal_entries e ON e.id = l.entry_id
		WHERE l.account_code = $1 AND e.entry_date <= $2 AND starts_with(e.idempotency_key, $3)
		  AND ($4 = '' OR e.revenue_stream = $4) AND ($5::date IS NULL OR e.entry_date >= $5::date)`,
		account, through, only, string(stream), from).Scan(&n)
	if err != nil {
		return 0, fmt.Errorf("read %s: %w", account, err)
	}
	return n, nil
}

// CheckControls runs the controls as of a moment over the entries whose keys start with only (” for all).
func CheckControls(ctx context.Context, tx pgx.Tx, asOf time.Time, only string) (Controls, error) {
	day := asOf.In(kampala)
	through := time.Date(day.Year(), day.Month(), day.Day(), 0, 0, 0, 0, time.UTC)
	var c Controls
	steps := []func(context.Context, pgx.Tx, time.Time, string, *Controls) error{
		sweepAndTrust, clearingAgeCheck, marginAndLeakage, refundLoss,
	}
	for _, step := range steps {
		if err := step(ctx, tx, through, only, &c); err != nil {
			return Controls{}, err
		}
	}
	for _, r := range c.Results {
		if !r.Passed && r.Name != ControlRefunds {
			c.FreezePayouts = true
		}
	}
	return c, nil
}

// sweepAndTrust is controls 1 and 2: the sweep that keeps the segregated bank equal to what parents are owed, and
// the one-to-one match of 1005, 2005, 1155 and the wallets.
func sweepAndTrust(ctx context.Context, tx pgx.Tx, through time.Time, only string, c *Controls) error {
	owed, err := sum(ctx, tx, WalletLiability, through, only, "", nil)
	if err != nil {
		return err
	}
	owed = -owed
	bank, err := sum(ctx, tx, SegregatedWallet, through, only, "", nil)
	if err != nil {
		return err
	}
	fees, err := sum(ctx, tx, DeferredWalletFees, through, only, "", nil)
	if err != nil {
		return err
	}
	var arriving int64
	for _, clearing := range []string{MobileMoneyClearing, CardClearing} {
		n, err := sum(ctx, tx, clearing, through, only, WalletTreasury, nil)
		if err != nil {
			return err
		}
		arriving += n
	}
	var wallets, walletFees int64
	err = tx.QueryRow(ctx, `SELECT COALESCE(sum(balance_ugx), 0)::bigint, COALESCE(sum(deferred_fee_ugx), 0)::bigint FROM wallet_accounts a
		WHERE $1 = '' OR EXISTS (SELECT 1 FROM wallet_topups t WHERE t.holder_id = a.holder_id AND starts_with(t.idempotency_key, $1))`, only).
		Scan(&wallets, &walletFees)
	if err != nil {
		return fmt.Errorf("read the wallets: %w", err)
	}
	c.Sweep = owed - bank - arriving
	c.Results = append(c.Results, ControlResult{Name: ControlSweep, Passed: true, Variance: c.Sweep,
		Detail: fmt.Sprintf("2005 %d, 1005 %d, wallet money in clearing %d", owed, bank, arriving)})
	variance := abs(bank-owed) + abs(wallets-owed) + abs(walletFees-fees)
	c.Results = append(c.Results, ControlResult{Name: ControlTrust, Passed: variance == 0, Variance: variance,
		Detail: fmt.Sprintf("1005 %d, 2005 %d, wallets %d; 1155 %d, wallet fees %d", bank, owed, wallets, fees, walletFees)})
	return nil
}

// clearingAgeCheck is the rest of control 2: what is still in 1010 or 1020 beyond the last two days' payments has
// waited longer than 48 hours for its provider.
func clearingAgeCheck(ctx context.Context, tx pgx.Tx, through time.Time, only string, c *Controls) error {
	cutoff := through.Add(-clearingAge)
	var stale int64
	for _, clearing := range []string{MobileMoneyClearing, CardClearing} {
		balance, err := sum(ctx, tx, clearing, through, only, "", nil)
		if err != nil {
			return err
		}
		var recent int64
		err = tx.QueryRow(ctx, `SELECT COALESCE(sum(l.debit_minor), 0)::bigint
			FROM journal_lines l JOIN journal_entries e ON e.id = l.entry_id
			WHERE l.account_code = $1 AND e.entry_date >= $2 AND e.entry_date <= $3 AND starts_with(e.idempotency_key, $4)`,
			clearing, cutoff, through, only).Scan(&recent)
		if err != nil {
			return fmt.Errorf("read recent %s payments: %w", clearing, err)
		}
		if old := balance - recent; old > 0 {
			stale += old
		}
	}
	c.Results = append(c.Results, ControlResult{Name: ControlClearing, Passed: stale == 0, Variance: stale,
		Detail: fmt.Sprintf("UGX %d in clearing for over 48 hours", stale)})
	return nil
}

// marginAndLeakage is control 3, over the month of the day being checked: the pools are 40% of net B2C revenue,
// and no B2B entry touches them.
func marginAndLeakage(ctx context.Context, tx pgx.Tx, through time.Time, only string, c *Controls) error {
	reported := through.AddDate(0, 0, -1)
	from := monthOf(reported)
	total := func(account string) (int64, error) {
		return sum(ctx, tx, account, reported, only, B2CMarketplace, &from)
	}
	var pools, fees int64
	for _, a := range []string{AsyncCOGS, LiveCOGS} {
		n, err := total(a)
		if err != nil {
			return err
		}
		pools += n
	}
	revenue, err := total(B2CRevenue)
	if err != nil {
		return err
	}
	revenue = -revenue
	for _, a := range []string{GatewayFees, AppStoreCommissions} {
		n, err := total(a)
		if err != nil {
			return err
		}
		fees += n
	}
	net := revenue - fees
	passed := pools == 0 && net <= 0
	if net > 0 {
		c.Margin = float64(pools) / float64(net)
		passed = c.Margin >= marginLow && c.Margin <= marginHigh
	}
	c.Results = append(c.Results, ControlResult{Name: ControlMargin, Passed: passed,
		Detail: fmt.Sprintf("pools %d on net B2C revenue %d (%.4f) in %s", pools, net, c.Margin, from.Format("January 2006"))})

	var leaks int64
	err = tx.QueryRow(ctx, `SELECT count(*) FROM journal_lines l JOIN journal_entries e ON e.id = l.entry_id
		WHERE l.account_code IN ($1, $2) AND e.revenue_stream = $3 AND starts_with(e.idempotency_key, $4)`,
		AsyncPool, LivePool, string(B2BInstitutional), only).Scan(&leaks)
	if err != nil {
		return fmt.Errorf("check for B2B lines on the pools: %w", err)
	}
	c.Results = append(c.Results, ControlResult{Name: ControlLeakage, Passed: leaks == 0, Variance: leaks,
		Detail: fmt.Sprintf("%d B2B lines on the teacher pools", leaks)})
	return nil
}

// refundLoss is control 4's money half: wallet refund losses this month stay under 0.5% of the month's top-ups.
// It flags and never freezes.
func refundLoss(ctx context.Context, tx pgx.Tx, through time.Time, only string, c *Controls) error {
	from := monthOf(through.AddDate(0, 0, -1))
	loss, err := sum(ctx, tx, RefundLoss, through, only, WalletTreasury, &from)
	if err != nil {
		return err
	}
	toppedUp, err := sum(ctx, tx, WalletLiability, through, only, WalletTreasury, &from)
	if err != nil {
		return err
	}
	toppedUp = -toppedUp
	limit := ofBP(max(toppedUp, 0), refundLossBP)
	c.Results = append(c.Results, ControlResult{Name: ControlRefunds, Passed: loss <= limit, Variance: max(loss-limit, 0),
		Detail: fmt.Sprintf("refund losses %d against a limit of %d", loss, limit)})
	return nil
}

func abs(n int64) int64 {
	if n < 0 {
		return -n
	}
	return n
}

// ControlsDay is the Kampala day whose controls run at now, and whether its 06:00 has come.
func ControlsDay(now time.Time) (time.Time, bool) {
	eat := now.In(kampala)
	return time.Date(eat.Year(), eat.Month(), eat.Day(), 0, 0, 0, 0, time.UTC), eat.Hour() >= controlsHour
}

// ControlsRecorded reports whether the day's controls have run.
func ControlsRecorded(ctx context.Context, tx pgx.Tx, day time.Time) (bool, error) {
	var done bool
	if err := tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM ledger_control_runs WHERE day = $1)`, day).Scan(&done); err != nil {
		return false, fmt.Errorf("read the day's controls: %w", err)
	}
	return done, nil
}

// RecordControls stores the day's results and, when nothing freezes payouts, closes every month whose pools are
// settled (CLOSING), returning how many it closed (spec section 5, step 6).
func RecordControls(ctx context.Context, tx pgx.Tx, day time.Time, c Controls) (int, error) {
	for _, r := range c.Results {
		_, err := tx.Exec(ctx, `INSERT INTO ledger_control_runs (day, control, passed, variance, detail) VALUES ($1, $2, $3, $4, $5)
			ON CONFLICT (day, control) DO UPDATE SET passed = $3, variance = $4, detail = $5, checked_at = now()`,
			day, r.Name, r.Passed, r.Variance, r.Detail)
		if err != nil {
			return 0, fmt.Errorf("record the %s control: %w", r.Name, err)
		}
	}
	if c.FreezePayouts {
		return 0, nil
	}
	// An open audit blocker keeps every month open until someone resolves it (audit spec, Tier 1).
	if open, err := OpenBlockers(ctx, tx); err != nil || open > 0 {
		return 0, err
	}
	tag, err := tx.Exec(ctx, `UPDATE accounting_periods SET status = 'CLOSED', changed_at = now() WHERE status = 'CLOSING' AND period_start < $1`, monthOf(day))
	if err != nil {
		return 0, fmt.Errorf("close the settled months: %w", err)
	}
	return int(tag.RowsAffected()), nil
}

// PayoutsFrozen reports whether the latest day's controls failed anything that freezes automated payouts, or an
// audit blocker is still open.
func PayoutsFrozen(ctx context.Context, tx pgx.Tx) (bool, error) {
	var frozen bool
	err := tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM ledger_control_runs
		WHERE day = (SELECT max(day) FROM ledger_control_runs) AND NOT passed AND control <> $1)
		OR EXISTS (SELECT 1 FROM audit_exceptions WHERE severity = $2 AND resolved_at IS NULL)`, ControlRefunds, SeverityP1).Scan(&frozen)
	if err != nil {
		return false, fmt.Errorf("read the payout freeze: %w", err)
	}
	return frozen, nil
}

// InClearing is what still waits in a clearing account for its provider: Study Credits top-ups when wallet is
// true, every other payment when false.
func InClearing(ctx context.Context, tx pgx.Tx, clearing string, wallet bool) (int64, error) {
	var n int64
	err := tx.QueryRow(ctx, `SELECT COALESCE(sum(l.debit_minor - l.credit_minor), 0)::bigint
		FROM journal_lines l JOIN journal_entries e ON e.id = l.entry_id
		WHERE l.account_code = $1 AND (e.revenue_stream = $2) = $3`, clearing, string(WalletTreasury), wallet).Scan(&n)
	if err != nil {
		return 0, fmt.Errorf("read %s: %w", clearing, err)
	}
	return n, nil
}

// Balance is Σ(debit − credit) on an account over the whole ledger.
func Balance(ctx context.Context, tx pgx.Tx, account string) (int64, error) {
	return sum(ctx, tx, account, time.Date(9999, 12, 31, 0, 0, 0, 0, time.UTC), "", "", nil)
}
