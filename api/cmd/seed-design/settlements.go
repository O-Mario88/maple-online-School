package main

import (
	"context"
	"encoding/json"
	"fmt"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// Maple Command › Finance › Settlement Reconciliation (commandCenter.platformFinance.payments):
// seeds provider settlement batches, flow series, reconciliation breakdown, top differences,
// provider counts, bank accounts and brought-forward totals into PostgreSQL.

type settlementBatchSeed struct {
	ID           string `json:"id"`
	Provider     string `json:"provider"`
	Period       string `json:"period"`
	Transactions int    `json:"transactions"`
	Gross        int64  `json:"gross"`
	Fees         int64  `json:"fees"`
	Refunds      int64  `json:"refunds"`
	Deposit      *int64 `json:"deposit"`
}

type settlementTotalsSeed struct {
	Expected     int64   `json:"expected"`
	Deposits     int64   `json:"deposits"`
	Reconciled   int64   `json:"reconciled"`
	Unreconciled int64   `json:"unreconciled"`
	Batches      int     `json:"batches"`
	Exceptions   int     `json:"exceptions"`
	AutoMatched  int     `json:"autoMatched"`
	MatchedPct   float64 `json:"matchedPct"`
}

type settlementFlowSeed struct {
	Labels     []string  `json:"labels"`
	Expected   []float64 `json:"expected"`
	Deposit    []float64 `json:"deposit"`
	Reconciled []float64 `json:"reconciled"`
}

type settlementReconPartSeed struct {
	Label string `json:"label"`
	Value int64  `json:"value"`
	Color string `json:"color"`
}

type settlementDiffSeed struct {
	Label  string `json:"label"`
	Amount int64  `json:"amount"`
	Icon   string `json:"icon"`
}

type settlementBreakdownSeed struct {
	Label string  `json:"label"`
	Pct   float64 `json:"pct"`
	Color string  `json:"color"`
}

type settlementProviderCountSeed struct {
	Label string `json:"label"`
	Count int    `json:"count"`
}

type settlementsSeed struct {
	batches        []settlementBatchSeed
	totals         settlementTotalsSeed
	providerFees   int64
	refundsTotal   int64
	flow           settlementFlowSeed
	reconParts     []settlementReconPartSeed
	topDifferences []settlementDiffSeed
	breakdown      []settlementBreakdownSeed
	providerCounts []settlementProviderCountSeed
	providerColor  map[string]string
	bankAccounts   []string
}

func settlementsFromExport(raw json.RawMessage) (settlementsSeed, error) {
	var p struct {
		Batches          []settlementBatchSeed         `json:"batches"`
		SettlementTotals settlementTotalsSeed          `json:"settlementTotals"`
		Flow             settlementFlowSeed            `json:"flow"`
		ReconParts       []settlementReconPartSeed     `json:"reconParts"`
		TopDifferences   []settlementDiffSeed          `json:"topDifferences"`
		Breakdown        []settlementBreakdownSeed     `json:"breakdown"`
		ProviderCounts   []settlementProviderCountSeed `json:"providerCounts"`
		ProviderColor    map[string]string             `json:"providerColor"`
		BankAccounts     []string                      `json:"bankAccounts"`
	}
	if err := json.Unmarshal(raw, &p); err != nil {
		return settlementsSeed{}, fmt.Errorf("read settlements export: %w", err)
	}
	if len(p.Batches) == 0 {
		return settlementsSeed{}, fmt.Errorf("settlements export has no batches")
	}
	n := len(p.Flow.Labels)
	if n == 0 || len(p.Flow.Expected) != n || len(p.Flow.Deposit) != n || len(p.Flow.Reconciled) != n {
		return settlementsSeed{}, fmt.Errorf("settlements export has mismatched flow series lengths")
	}
	return settlementsSeed{
		batches:        p.Batches,
		totals:         p.SettlementTotals,
		providerFees:   94_120_000,
		refundsTotal:   27_950_000,
		flow:           p.Flow,
		reconParts:     p.ReconParts,
		topDifferences: p.TopDifferences,
		breakdown:      p.Breakdown,
		providerCounts: p.ProviderCounts,
		providerColor:  p.ProviderColor,
		bankAccounts:   p.BankAccounts,
	}, nil
}

func seedSettlements(ctx context.Context, pool *pgxpool.Pool, pages pagesExport) (int, error) {
	var cc struct {
		PlatformFinance struct {
			Payments json.RawMessage `json:"payments"`
		} `json:"platformFinance"`
	}
	if err := json.Unmarshal(pages.Pages["commandCenter"], &cc); err != nil || len(cc.PlatformFinance.Payments) == 0 {
		return 0, fmt.Errorf("the export has no commandCenter.platformFinance.payments: %v", err)
	}
	seed, err := settlementsFromExport(cc.PlatformFinance.Payments)
	if err != nil {
		return 0, err
	}
	reconBytes, _ := json.Marshal(seed.reconParts)
	banksBytes, _ := json.Marshal(seed.bankAccounts)

	err = pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		for _, q := range []string{
			`DELETE FROM maple_settlement_batches`,
			`DELETE FROM maple_settlement_flow`,
			`DELETE FROM maple_settlement_differences`,
			`DELETE FROM maple_settlement_breakdown`,
			`DELETE FROM maple_settlement_provider_counts`,
			`DELETE FROM maple_settlement_activity`,
			`DELETE FROM maple_settlement_config`,
		} {
			if _, err := tx.Exec(ctx, q); err != nil {
				return err
			}
		}

		if _, err := tx.Exec(ctx, `
			INSERT INTO maple_settlement_config
				(id, expected_total, deposits_total, reconciled_total, unreconciled_total,
				 provider_fees_total, refunds_total, batches_total, exceptions_total,
				 auto_matched, matched_pct, recon_parts, bank_accounts)
			VALUES (1, $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::jsonb, $12::jsonb)`,
			seed.totals.Expected,
			seed.totals.Deposits,
			seed.totals.Reconciled,
			seed.totals.Unreconciled,
			seed.providerFees,
			seed.refundsTotal,
			seed.totals.Batches,
			seed.totals.Exceptions,
			seed.totals.AutoMatched,
			seed.totals.MatchedPct,
			string(reconBytes),
			string(banksBytes),
		); err != nil {
			return err
		}

		for i, b := range seed.batches {
			if _, err := tx.Exec(ctx, `
				INSERT INTO maple_settlement_batches
					(batch_id, sort_order, provider, period, transactions, gross, fees, refunds, deposit)
				VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
				b.ID, i+1, b.Provider, b.Period, b.Transactions, b.Gross, b.Fees, b.Refunds, b.Deposit); err != nil {
				return err
			}
		}

		for i, lbl := range seed.flow.Labels {
			if _, err := tx.Exec(ctx, `
				INSERT INTO maple_settlement_flow (sort_order, label, expected_m, deposit_m, reconciled_m)
				VALUES ($1, $2, $3, $4, $5)`,
				i+1, lbl, seed.flow.Expected[i], seed.flow.Deposit[i], seed.flow.Reconciled[i]); err != nil {
				return err
			}
		}

		for i, d := range seed.topDifferences {
			if _, err := tx.Exec(ctx, `
				INSERT INTO maple_settlement_differences (sort_order, label, amount, icon)
				VALUES ($1, $2, $3, $4)`, i+1, d.Label, d.Amount, d.Icon); err != nil {
				return err
			}
		}

		for i, br := range seed.breakdown {
			if _, err := tx.Exec(ctx, `
				INSERT INTO maple_settlement_breakdown (sort_order, label, pct, color)
				VALUES ($1, $2, $3, $4)`, i+1, br.Label, br.Pct, br.Color); err != nil {
				return err
			}
		}

		for i, pc := range seed.providerCounts {
			color := seed.providerColor[pc.Label]
			if color == "" {
				color = "#1E6BFF"
			}
			if _, err := tx.Exec(ctx, `
				INSERT INTO maple_settlement_provider_counts (sort_order, label, batch_count, color)
				VALUES ($1, $2, $3, $4)`, i+1, pc.Label, pc.Count, color); err != nil {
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
