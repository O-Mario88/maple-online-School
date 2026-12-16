package main

import (
	"context"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// Maple Command › Finance › Revenue (Platform Revenue, Escrow & Commission Ledger), on the approved design: the ten
// October batches its table shows, stored as settlement batches with their evidence in the ledger (each day's
// marketplace payments, what is held for teachers in 2130 and Maple's commission in 4030, and the bank deposit once
// matched; PAY-20261025-001 still waits for its deposit). The months before October that its charts draw (May to
// September) can't come from records, so they are brought forward (maple_brought_forward, page "revenue"), with
// October's BYOS money and transactions, which Maple takes nothing on and no batch holds.
//
// The design's tiles (UGX 2.48B GMV in October) disagree with its own ten batches (UGX 3.87B); the page now draws
// October from the batches, so its tiles show what they hold.

const revenueForwardPage = "revenue"

type forwardKey struct{ measure, period string }

func sampleRevenueBatches() []settlementSeed {
	d := func(day int) time.Time { return time.Date(2026, time.October, day, 0, 0, 0, 0, time.UTC) }
	b := func(ref, provider string, day, payments int, gross, fees, escrow int64, settled bool) settlementSeed {
		s := settlementSeed{Reference: ref, Provider: provider, Day: d(day), Payments: payments, Gross: gross, Fees: fees, Escrow: escrow}
		if settled {
			s.Deposit = deposited(gross - fees)
		}
		return s
	}
	return []settlementSeed{
		b("ST-20261031-001", "Stripe", 31, 2348, 485_200_000, 14_556_000, 346_220_000, true),
		b("FW-20261030-001", "Flutterwave", 30, 1982, 412_650_000, 12_379_500, 296_110_000, true),
		b("PAY-20261029-001", "Paystack", 29, 1456, 298_400_000, 8_952_000, 214_990_000, true),
		b("MOMO-20261028-001", "MTN MoMo", 28, 3240, 612_800_000, 18_384_000, 441_840_000, true),
		b("ST-20261027-001", "Stripe", 27, 2110, 435_600_000, 13_068_000, 313_632_000, true),
		b("FW-20261026-001", "Flutterwave", 26, 1876, 368_900_000, 11_067_000, 265_608_000, true),
		b("PAY-20261025-001", "Paystack", 25, 1342, 278_450_000, 8_353_500, 200_484_000, false),
		b("MOMO-20261024-001", "Airtel Money", 24, 1978, 352_600_000, 10_578_000, 253_872_000, true),
		b("ST-20261023-001", "Stripe", 23, 1654, 298_750_000, 8_962_500, 215_100_000, true),
		b("FW-20261022-001", "Flutterwave", 22, 1834, 327_800_000, 9_834_000, 235_008_000, true),
	}
}

// revenueForward is the design's charts for May to September (in billions there: gross from Marketplace vs. BYOS,
// the rest from Revenue Breakdown), September's transactions (October's 24,832 less the design's 27% rise) and
// October's BYOS money and transactions.
func revenueForward() map[forwardKey]int64 {
	const billion = 1_000_000_000
	months := []string{"2026-05", "2026-06", "2026-07", "2026-08", "2026-09"}
	gross := []float64{0.85, 0.82, 0.95, 1.08, 1.12}
	escrow := []float64{0.52, 0.6, 0.78, 0.92, 1.05}
	maple := []float64{0.2, 0.22, 0.26, 0.32, 0.38}
	fees := []float64{0.09, 0.1, 0.12, 0.16, 0.2}
	byos := []float64{0.06, 0.06, 0.08, 0.1, 0.12}
	out := map[forwardKey]int64{}
	for i, m := range months {
		for measure, v := range map[string]float64{"gross": gross[i], "escrow": escrow[i], "maple": maple[i], "fees": fees[i], "byos_gross": byos[i]} {
			out[forwardKey{measure, m}] = int64(v*billion + 0.5)
		}
	}
	out[forwardKey{"transactions", "2026-09"}] = 19_553
	out[forwardKey{"byos_gross", "2026-10"}] = 250_000_000
	out[forwardKey{"byos_transactions", "2026-10"}] = 616
	return out
}

// seedRevenue stores the October batches and the figures brought forward, once; a second run changes nothing.
func seedRevenue(ctx context.Context, pool *pgxpool.Pool, adminEmail string, now time.Time) (int, error) {
	batches := sampleRevenueBatches()
	err := pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		var admin int64
		if err := tx.QueryRow(ctx, `SELECT id FROM accounts_user WHERE email = $1`, adminEmail).Scan(&admin); err != nil {
			return fmt.Errorf("the design admin %s: %w", adminEmail, err)
		}
		for _, s := range batches {
			if err := storeSettlement(ctx, tx, s, admin, now); err != nil {
				return fmt.Errorf("%s: %w", s.ref(), err)
			}
		}
		if _, err := tx.Exec(ctx, `DELETE FROM maple_brought_forward WHERE page = $1`, revenueForwardPage); err != nil {
			return err
		}
		for k, amount := range revenueForward() {
			if _, err := tx.Exec(ctx, `INSERT INTO maple_brought_forward (page, measure, period, amount) VALUES ($1, $2, $3, $4)`,
				revenueForwardPage, k.measure, k.period, amount); err != nil {
				return err
			}
		}
		return nil
	})
	return len(batches), err
}
