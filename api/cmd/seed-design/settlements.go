package main

import (
	"context"
	"fmt"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/ledger"
)

// Maple Command › Finance › Settlements, on the approved mockup (13 Dec 2026): December's twelve provider batches,
// ST-1031 to ST-1042. Each batch is stored with its evidence in the ledger: the provider's receipts into clearing
// (named by provider), the refunds taken back out, and, once matched, the bank deposit. Eight are reconciled, two
// wait for their deposit, and two were matched with a difference not yet explained: MTN MoMo's 250,000 short on
// ST-1042 and Flutterwave's 50,000 over on ST-1040. The mockup's today is 13 December; every day keeps its distance
// from it, before the seed's today.

const settlementsSource = "design_settlement"

// sampleSettlementsToday is the mockup's today: its newest batch is the day before.
var sampleSettlementsToday = time.Date(2026, time.December, 13, 0, 0, 0, 0, time.UTC)

type settlementSeed struct {
	Number               int
	Provider             string
	Day                  time.Time
	Payments             int
	Gross, Fees, Refunds int64
	Deposit              *int64
	// Escrow is what the batch holds for teachers (2130); the rest of what reached Maple is its commission (4030).
	// With none, the batch is a school's prepaid payment (2020).
	Escrow int64
	// Reference, when set, is the provider's own batch reference, from before Maple numbered its batches ST-.
	Reference string
}

func (s settlementSeed) ref() string {
	if s.Reference != "" {
		return s.Reference
	}
	return "ST-" + strconv.Itoa(s.Number)
}
func (s settlementSeed) expected() int64 { return s.Gross - s.Fees - s.Refunds }

// clearingOf is where a provider's money waits: mobile money in 1010, cards in 1020.
func clearingOf(provider string) string {
	if strings.Contains(provider, "MoMo") || strings.Contains(provider, "Airtel") {
		return ledger.MobileMoneyClearing
	}
	return ledger.CardClearing
}

func deposited(n int64) *int64 { return &n }

// sampleSettlements are the mockup's twelve batches, newest first. ST-1042 to ST-1039 are the four it shows; the
// rest make up its totals: UGX 125M gross, 3M fees, 2M refunds, 120M expected, 109.8M deposited and 10M pending.
func sampleSettlements() []settlementSeed {
	d := func(day int) time.Time { return time.Date(2026, time.December, day, 0, 0, 0, 0, time.UTC) }
	return []settlementSeed{
		{1042, "MTN MoMo", d(12), 248, 25_000_000, 500_000, 100_000, deposited(24_150_000), 0, ""},
		{1041, "Airtel Money", d(12), 96, 6_200_000, 200_000, 0, nil, 0, ""},
		{1040, "Flutterwave", d(11), 145, 15_500_000, 400_000, 100_000, deposited(15_050_000), 0, ""},
		{1039, "Stripe", d(11), 82, 10_300_000, 300_000, 0, deposited(10_000_000), 0, ""},
		{1038, "MTN MoMo", d(10), 87, 4_200_000, 120_000, 80_000, nil, 0, ""},
		{1037, "Flutterwave", d(9), 132, 9_800_000, 240_000, 360_000, deposited(9_200_000), 0, ""},
		{1036, "Stripe", d(8), 64, 7_600_000, 220_000, 180_000, deposited(7_200_000), 0, ""},
		{1035, "MTN MoMo", d(7), 231, 11_200_000, 230_000, 370_000, deposited(10_600_000), 0, ""},
		{1034, "Airtel Money", d(6), 88, 5_400_000, 160_000, 140_000, deposited(5_100_000), 0, ""},
		{1033, "MTN MoMo", d(4), 204, 10_600_000, 210_000, 290_000, deposited(10_100_000), 0, ""},
		{1032, "Flutterwave", d(3), 118, 9_400_000, 230_000, 170_000, deposited(9_000_000), 0, ""},
		{1031, "Stripe", d(2), 70, 9_800_000, 190_000, 210_000, deposited(9_400_000), 0, ""},
	}
}

// seedSettlements stores the batches and their ledger evidence, once; a second run changes nothing.
func seedSettlements(ctx context.Context, pool *pgxpool.Pool, adminEmail string, now time.Time) (int, error) {
	today := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, time.UTC)
	shift := int(today.Sub(sampleSettlementsToday).Hours() / 24)
	seeds := sampleSettlements()
	err := pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		var admin int64
		if err := tx.QueryRow(ctx, `SELECT id FROM accounts_user WHERE email = $1`, adminEmail).Scan(&admin); err != nil {
			return fmt.Errorf("the design admin %s: %w", adminEmail, err)
		}
		for _, s := range seeds {
			s.Day = s.Day.AddDate(0, 0, shift)
			if err := storeSettlement(ctx, tx, s, admin, now); err != nil {
				return fmt.Errorf("%s: %w", s.ref(), err)
			}
		}
		_, err := tx.Exec(ctx, `SELECT setval('maple_settlement_batch_number',
			GREATEST((SELECT max(substr(reference, 4)::bigint) FROM maple_settlement_batches WHERE reference ~ '^ST-[0-9]+$'), 1000))`)
		return err
	})
	return len(seeds), err
}

// settlementTimes is when a seeded batch was made from the ledger (9am Kampala the day after its payments) and
// when its deposit was matched (three hours later), each kept before now so the page's history has no future. A
// month's last day is batched that evening instead (7pm Kampala, matched at 10pm), so its deposit is booked before the month closes.
func settlementTimes(day, now time.Time) (created, matched time.Time) {
	created = day.AddDate(0, 0, 1).Add(6 * time.Hour)
	if created.Month() != day.Month() {
		created = day.Add(16 * time.Hour)
	}
	matched = created.Add(3 * time.Hour)
	if matched.After(now) {
		matched = now.Add(-time.Hour)
		created = matched.Add(-3 * time.Hour)
	}
	return created, matched
}

func storeSettlement(ctx context.Context, tx pgx.Tx, s settlementSeed, admin int64, now time.Time) error {
	clearing, key := clearingOf(s.Provider), "design-settlement:"+s.ref()+":"
	// The provider's money in, net of its fees: held as a prepaid payment of Maple's (B2B, so no teacher pools), or
	// for a marketplace batch, held for its teachers with the rest Maple's commission.
	receipt := ledger.Entry{Key: key + "receipts", Stream: ledger.B2BInstitutional, Date: s.Day, SourceType: settlementsSource, SourceID: s.ref(),
		Description: fmt.Sprintf("%s payments, %d of them", s.Provider, s.Payments),
		Lines: []ledger.Line{
			{Account: clearing, Debit: s.Gross - s.Fees}, {Account: ledger.GatewayFees, Debit: s.Fees},
			{Account: ledger.DeferredB2B, Credit: s.Gross},
		}}
	if s.Escrow > 0 {
		receipt.Stream = ledger.AddonTutoring
		receipt.Lines[2] = ledger.Line{Account: ledger.TutoringEscrow, Credit: s.Escrow}
		receipt.Lines = append(receipt.Lines, ledger.Line{Account: ledger.TutoringCommission, Credit: s.Gross - s.Escrow})
	}
	entries := []ledger.Entry{receipt.WithProvider(s.Provider)}
	if s.Refunds > 0 {
		refund := ledger.Entry{Key: key + "refunds", Stream: ledger.B2BInstitutional, Date: s.Day, SourceType: settlementsSource, SourceID: s.ref(),
			Description: s.Provider + " refunds",
			Lines:       []ledger.Line{{Account: ledger.DeferredB2B, Debit: s.Refunds}, {Account: clearing, Credit: s.Refunds}}}
		entries = append(entries, refund.WithProvider(s.Provider))
	}
	ids := make([]int64, 0, len(entries))
	for _, e := range entries {
		posted, err := ledger.Post(ctx, tx, e)
		if err != nil {
			return err
		}
		ids = append(ids, posted.ID)
	}
	created, at := settlementTimes(s.Day, now)
	var matched *time.Time
	if s.Deposit != nil {
		matched = &at
	}
	var id int64
	err := tx.QueryRow(ctx, `INSERT INTO maple_settlement_batches
			(reference, clearing, wallet, day, transactions, gross_ugx, fees_ugx, refunds_ugx, deposit_ugx, matched_at, created_at, created_by, provider)
		VALUES ($1, $2, false, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
		ON CONFLICT (reference) DO UPDATE SET reference = EXCLUDED.reference RETURNING id`,
		s.ref(), clearing, s.Day, s.Payments, s.Gross, s.Fees, s.Refunds, s.Deposit, matched, created, admin, s.Provider).Scan(&id)
	if err != nil {
		return fmt.Errorf("store the batch: %w", err)
	}
	if _, err := tx.Exec(ctx, `INSERT INTO maple_settlement_batch_entries (batch_id, entry_id) SELECT $1, unnest($2::bigint[]) ON CONFLICT DO NOTHING`, id, ids); err != nil {
		return fmt.Errorf("hold the batch's entries: %w", err)
	}
	if s.Deposit == nil {
		return nil
	}
	settled := min(*s.Deposit, s.expected())
	deposit := ledger.Entry{Key: "settlement-batch:" + s.ref() + ":deposit", Stream: ledger.Settlement, Date: *matched, SourceType: "settlement_batch",
		SourceID: s.ref(), PostedBy: &admin, Description: s.Provider + " settlement " + s.ref(),
		Lines: []ledger.Line{{Account: ledger.OperatingBank, Debit: *s.Deposit}, {Account: clearing, Credit: settled}}}
	if excess := *s.Deposit - settled; excess > 0 {
		deposit.Lines = append(deposit.Lines, ledger.Line{Account: ledger.UnidentifiedReceipts, Credit: excess})
	}
	_, err = ledger.Post(ctx, tx, deposit)
	return err
}
