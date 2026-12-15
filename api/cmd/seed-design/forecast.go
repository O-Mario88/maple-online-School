package main

import (
	"context"
	"encoding/json"
	"fmt"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// Maple Command › Finance › Financial Forecasting & Treasury Planning
// (commandCenter.platformFinance.planning): seeds the 12-month operating plan lines, monthly
// capex & financing schedules, and treasury/scenario defaults into PostgreSQL.

type forecastLineSeed struct {
	Name   string  `json:"name"`
	Kind   string  `json:"kind"`
	Values []int64 `json:"values"`
}

type forecastTreasurySeed struct {
	Opening          int64   `json:"opening"`
	OpeningLabel     string  `json:"openingLabel"`
	CollectedInMonth float64 `json:"collectedInMonth"`
	LastRevenue      int64   `json:"lastRevenue"`
	Capex            []int64 `json:"capex"`
	Financing        []int64 `json:"financing"`
	RunwayTarget     int     `json:"runwayTarget"`
	ReserveMonths    int     `json:"reserveMonths"`
	LiquidityTarget  float64 `json:"liquidityTarget"`
	LastYear         struct {
		Revenue  int64 `json:"revenue"`
		Expenses int64 `json:"expenses"`
	} `json:"lastYear"`
}

type forecastSeed struct {
	months   []string
	plan     []forecastLineSeed
	treasury forecastTreasurySeed
}

func forecastFromExport(raw json.RawMessage) (forecastSeed, error) {
	var pl struct {
		Months   []string             `json:"months"`
		Plan     []forecastLineSeed   `json:"plan"`
		Treasury forecastTreasurySeed `json:"treasury"`
	}
	if err := json.Unmarshal(raw, &pl); err != nil {
		return forecastSeed{}, fmt.Errorf("read forecast export: %w", err)
	}
	if len(pl.Months) == 0 {
		return forecastSeed{}, fmt.Errorf("forecast export has no months")
	}
	if len(pl.Plan) == 0 {
		return forecastSeed{}, fmt.Errorf("forecast export has no plan lines")
	}
	for _, line := range pl.Plan {
		if len(line.Values) != len(pl.Months) {
			return forecastSeed{}, fmt.Errorf("forecast line %q has %d values, want %d", line.Name, len(line.Values), len(pl.Months))
		}
	}
	if len(pl.Treasury.Capex) != len(pl.Months) || len(pl.Treasury.Financing) != len(pl.Months) {
		return forecastSeed{}, fmt.Errorf("forecast treasury capex/financing length mismatch with months")
	}
	return forecastSeed{
		months:   pl.Months,
		plan:     pl.Plan,
		treasury: pl.Treasury,
	}, nil
}

func seedForecast(ctx context.Context, pool *pgxpool.Pool, pages pagesExport) (int, error) {
	var cc struct {
		PlatformFinance struct {
			Planning json.RawMessage `json:"planning"`
		} `json:"platformFinance"`
	}
	if err := json.Unmarshal(pages.Pages["commandCenter"], &cc); err != nil || len(cc.PlatformFinance.Planning) == 0 {
		return 0, fmt.Errorf("the export has no commandCenter.platformFinance.planning: %v", err)
	}
	seed, err := forecastFromExport(cc.PlatformFinance.Planning)
	if err != nil {
		return 0, err
	}
	err = pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		for _, q := range []string{
			`DELETE FROM maple_forecast_runs`,
			`DELETE FROM maple_forecast_line_values`,
			`DELETE FROM maple_forecast_lines`,
			`DELETE FROM maple_forecast_months`,
			`DELETE FROM maple_forecast_settings`,
		} {
			if _, err := tx.Exec(ctx, q); err != nil {
				return err
			}
		}
		for i, lbl := range seed.months {
			if _, err := tx.Exec(ctx, `
				INSERT INTO maple_forecast_months (month_order, label, capex, financing)
				VALUES ($1, $2, $3, $4)`,
				i+1, lbl, seed.treasury.Capex[i], seed.treasury.Financing[i]); err != nil {
				return err
			}
		}
		for i, l := range seed.plan {
			var lineID int64
			if err := tx.QueryRow(ctx, `
				INSERT INTO maple_forecast_lines (name, kind, sort_order)
				VALUES ($1, $2, $3) RETURNING id`,
				l.Name, l.Kind, i+1).Scan(&lineID); err != nil {
				return err
			}
			for mIdx, val := range l.Values {
				if _, err := tx.Exec(ctx, `
					INSERT INTO maple_forecast_line_values (line_id, month_order, amount)
					VALUES ($1, $2, $3)`,
					lineID, mIdx+1, val); err != nil {
					return err
				}
			}
		}
		_, err := tx.Exec(ctx, `
			INSERT INTO maple_forecast_settings (
				id, opening_cash, opening_label, collected_in_month, last_revenue,
				runway_target, reserve_months, liquidity_target,
				last_year_revenue, last_year_expenses,
				custom_rev_factor, custom_fixed_factor, custom_note, updated_by
			) VALUES (
				1, $1, $2, $3, $4,
				$5, $6, $7,
				$8, $9,
				1.1, 0.95, '+10% rev, −5% fixed', 'seed-design'
			)`,
			seed.treasury.Opening, seed.treasury.OpeningLabel, seed.treasury.CollectedInMonth, seed.treasury.LastRevenue,
			seed.treasury.RunwayTarget, seed.treasury.ReserveMonths, seed.treasury.LiquidityTarget,
			seed.treasury.LastYear.Revenue, seed.treasury.LastYear.Expenses)
		return err
	})
	if err != nil {
		return 0, err
	}
	return len(seed.plan), nil
}
