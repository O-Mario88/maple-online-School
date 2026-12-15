package main

import (
	"context"
	"encoding/json"
	"fmt"
	"math"
	"strings"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// Maple Command › Platform Revenue, Escrow & Commission Ledger (commandCenter.finance):
// seeds settlement batches for reconciliation, monthly breakdown / marketplace-vs-BYOS series,
// payment method shares and monthly summary figures into PostgreSQL.

type revBatchSeed struct {
	N        int    `json:"n"`
	ID       string `json:"id"`
	Provider string `json:"provider"`
	Date     string `json:"date"`
	Txns     int    `json:"txns"`
	Gross    int64  `json:"gross"`
	Fees     int64  `json:"fees"`
	Escrow   int64  `json:"escrow"`
	Maple    int64  `json:"maple"`
	Status   string `json:"status"`
}

type revOctoberSeed struct {
	Gross           int64   `json:"gross"`
	Fees            int64   `json:"fees"`
	Escrow          int64   `json:"escrow"`
	CommissionRate  float64 `json:"commissionRate"`
	MarketplaceTxns int64   `json:"marketplaceTxns"`
	ByosTxns        int64   `json:"byosTxns"`
}

type revBreakdownSeed struct {
	Months []string  `json:"months"`
	Escrow []float64 `json:"escrow"`
	Maple  []float64 `json:"maple"`
	Fees   []float64 `json:"fees"`
	Byos   []float64 `json:"byos"`
}

type revMarketVsByosSeed struct {
	Months     []string  `json:"months"`
	Market     []float64 `json:"market"`
	Byos       []float64 `json:"byos"`
	Commission []float64 `json:"commission"`
}

type revMethodSeed struct {
	Label string `json:"label"`
	Pct   int    `json:"pct"`
	Color string `json:"color"`
}

type revenueSeed struct {
	batches      []revBatchSeed
	october      revOctoberSeed
	breakdown    revBreakdownSeed
	marketVsByos revMarketVsByosSeed
	methods      []revMethodSeed
}

func (s revenueSeed) commissionTenthPct() int64 {
	return int64(math.Round(s.october.CommissionRate * 10))
}

func methodColorKey(label, hex string) string {
	l := strings.ToLower(label)
	switch {
	case strings.Contains(l, "card") || strings.Contains(l, "stripe"):
		return "green"
	case strings.Contains(l, "paystack"):
		return "warning"
	case strings.Contains(l, "bank"):
		return "blueLine"
	default:
		_ = hex
		return "blue"
	}
}

func revenueFromExport(raw json.RawMessage) (revenueSeed, error) {
	var f struct {
		Batches      []revBatchSeed      `json:"batches"`
		October      revOctoberSeed      `json:"october"`
		Breakdown    revBreakdownSeed    `json:"breakdown"`
		MarketVsByos revMarketVsByosSeed `json:"marketVsByos"`
		Methods      []revMethodSeed     `json:"methods"`
	}
	if err := json.Unmarshal(raw, &f); err != nil {
		return revenueSeed{}, fmt.Errorf("read revenue export: %w", err)
	}
	if len(f.Batches) == 0 {
		return revenueSeed{}, fmt.Errorf("revenue export has no batches")
	}
	n := len(f.Breakdown.Months)
	if n == 0 || len(f.Breakdown.Escrow) != n || len(f.Breakdown.Maple) != n || len(f.Breakdown.Fees) != n || len(f.Breakdown.Byos) != n {
		return revenueSeed{}, fmt.Errorf("revenue export has mismatched breakdown lengths")
	}
	if len(f.MarketVsByos.Months) != n || len(f.MarketVsByos.Market) != n || len(f.MarketVsByos.Byos) != n || len(f.MarketVsByos.Commission) != n {
		return revenueSeed{}, fmt.Errorf("revenue export has mismatched marketVsByos lengths")
	}
	if len(f.Methods) == 0 {
		return revenueSeed{}, fmt.Errorf("revenue export has no payment methods")
	}
	return revenueSeed{
		batches:      f.Batches,
		october:      f.October,
		breakdown:    f.Breakdown,
		marketVsByos: f.MarketVsByos,
		methods:      f.Methods,
	}, nil
}

func seedRevenueEscrow(ctx context.Context, pool *pgxpool.Pool, pages pagesExport) (int, error) {
	var cc struct {
		Finance json.RawMessage `json:"finance"`
	}
	if err := json.Unmarshal(pages.Pages["commandCenter"], &cc); err != nil || len(cc.Finance) == 0 {
		return 0, fmt.Errorf("the export has no commandCenter.finance: %v", err)
	}
	seed, err := revenueFromExport(cc.Finance)
	if err != nil {
		return 0, err
	}
	err = pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		for _, q := range []string{
			`DELETE FROM maple_revenue_batches`,
			`DELETE FROM maple_revenue_monthly`,
			`DELETE FROM maple_revenue_methods`,
			`DELETE FROM maple_brought_forward WHERE page = 'revenue'`,
		} {
			if _, err := tx.Exec(ctx, q); err != nil {
				return err
			}
		}
		for _, b := range seed.batches {
			if _, err := tx.Exec(ctx, `
				INSERT INTO maple_revenue_batches
					(batch_no, batch_id, provider, settlement_date, txns, gross, fees, escrow, maple, status)
				VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
				b.N, b.ID, b.Provider, b.Date, b.Txns, b.Gross, b.Fees, b.Escrow, b.Maple, b.Status); err != nil {
				return err
			}
		}
		for i, lbl := range seed.breakdown.Months {
			if _, err := tx.Exec(ctx, `
				INSERT INTO maple_revenue_monthly
					(month_order, label, escrow_bn, maple_bn, fees_bn, byos_bn, market_bn, market_byos_bn, commission_pct)
				VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
				i+1, lbl, seed.breakdown.Escrow[i], seed.breakdown.Maple[i], seed.breakdown.Fees[i], seed.breakdown.Byos[i],
				seed.marketVsByos.Market[i], seed.marketVsByos.Byos[i], seed.marketVsByos.Commission[i]); err != nil {
				return err
			}
		}
		for i, m := range seed.methods {
			if _, err := tx.Exec(ctx, `
				INSERT INTO maple_revenue_methods (label, pct, color_key, sort_order)
				VALUES ($1, $2, $3, $4)`,
				m.Label, m.Pct, methodColorKey(m.Label, m.Color), i+1); err != nil {
				return err
			}
		}
		for _, kv := range []struct {
			k string
			v int64
		}{
			{"oct_gross", seed.october.Gross},
			{"oct_fees", seed.october.Fees},
			{"oct_escrow", seed.october.Escrow},
			{"oct_commission_tenth_pct", seed.commissionTenthPct()},
			{"oct_marketplace_txns", seed.october.MarketplaceTxns},
			{"oct_byos_txns", seed.october.ByosTxns},
			{"gmv_delta_pct", 28},
			{"net_delta_pct", 32},
			{"escrow_delta_pct", 24},
			{"txns_delta_pct", 27},
		} {
			if _, err := tx.Exec(ctx, `
				INSERT INTO maple_brought_forward (page, measure, period, amount)
				VALUES ('revenue', $1, 'all', $2)`, kv.k, kv.v); err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		return 0, err
	}
	return len(seed.batches), nil
}
