package main

import (
	"context"
	"encoding/json"
	"fmt"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// Maple Command › Finance › Platform Financial Reports (commandCenter.platformFinance.planning):
// stores prior-year comparative account balances and YTD cash-flow classifications in
// maple_brought_forward under page = 'reports'. Live P&L, Balance Sheet and ledger checksums are
// computed directly from the Corporate General Ledger tables.

type reportsSeed struct {
	priorYear   map[string]int64
	cfOperating int64
	cfInvesting int64
	cfFinancing int64
}

func reportsFromExport(raw json.RawMessage) (reportsSeed, error) {
	var pl struct {
		PriorYear   map[string]int64 `json:"priorYear"`
		CashFlowYtd struct {
			Operating int64 `json:"operating"`
			Investing int64 `json:"investing"`
			Financing int64 `json:"financing"`
		} `json:"cashFlowYtd"`
	}
	if err := json.Unmarshal(raw, &pl); err != nil {
		return reportsSeed{}, fmt.Errorf("read reports export: %w", err)
	}
	if len(pl.PriorYear) == 0 {
		return reportsSeed{}, fmt.Errorf("reports export has no priorYear comparatives")
	}
	return reportsSeed{
		priorYear:   pl.PriorYear,
		cfOperating: pl.CashFlowYtd.Operating,
		cfInvesting: pl.CashFlowYtd.Investing,
		cfFinancing: pl.CashFlowYtd.Financing,
	}, nil
}

func seedFinancialReports(ctx context.Context, pool *pgxpool.Pool, pages pagesExport) (int, error) {
	var cc struct {
		PlatformFinance struct {
			Planning json.RawMessage `json:"planning"`
		} `json:"platformFinance"`
	}
	if err := json.Unmarshal(pages.Pages["commandCenter"], &cc); err != nil || len(cc.PlatformFinance.Planning) == 0 {
		return 0, fmt.Errorf("the export has no commandCenter.platformFinance.planning: %v", err)
	}
	seed, err := reportsFromExport(cc.PlatformFinance.Planning)
	if err != nil {
		return 0, err
	}
	err = pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `DELETE FROM maple_financial_reports`); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `DELETE FROM maple_brought_forward WHERE page = 'reports'`); err != nil {
			return err
		}
		putBF := func(measure string, val int64) error {
			_, err := tx.Exec(ctx, `
				INSERT INTO maple_brought_forward (page, measure, period, amount)
				VALUES ('reports', $1, 'all', $2)`, measure, val)
			return err
		}
		for acct, amt := range seed.priorYear {
			if err := putBF("prior:"+acct, amt); err != nil {
				return err
			}
		}
		if err := putBF("cf_operating", seed.cfOperating); err != nil {
			return err
		}
		if err := putBF("cf_investing", seed.cfInvesting); err != nil {
			return err
		}
		return putBF("cf_financing", seed.cfFinancing)
	})
	if err != nil {
		return 0, err
	}
	return len(seed.priorYear), nil
}
