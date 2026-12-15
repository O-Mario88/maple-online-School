package main

import (
	"context"
	"encoding/json"
	"fmt"
	"math"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// Maple Command › Finance › Unit Economics & Profitability (commandCenter.platformFinance.ops):
// seeds segment allocation weights, cost-structure splits tied to GL accounts, top performing
// subjects, monthly revenue/direct cost trend points and learner/churn scalars into PostgreSQL.

type profitLearnersSeed struct {
	Paying       int64   `json:"paying"`
	NewYtd       int64   `json:"newYtd"`
	MonthlyChurn float64 `json:"monthlyChurn"`
	Months       int64   `json:"months"`
}

type profitSegmentSeed struct {
	Name     string  `json:"name"`
	Revenue  float64 `json:"revenue"`
	Direct   float64 `json:"direct"`
	Learners float64 `json:"learners"`
}

type profitCostPartSeed struct {
	Name   string `json:"name"`
	Amount int64  `json:"amount"`
	Icon   string `json:"icon"`
}

type profitCostGroupSeed struct {
	Account string               `json:"account"`
	Parts   []profitCostPartSeed `json:"parts"`
}

type profitCourseSeed struct {
	Name        string  `json:"name"`
	Learners    int     `json:"learners"`
	Revenue     int64   `json:"revenue"`
	DirectRatio float64 `json:"directRatio"`
}

type profitTrendSeed struct {
	Labels  []string  `json:"labels"`
	Revenue []float64 `json:"revenue"`
	Direct  []float64 `json:"direct"`
}

type profitabilitySeed struct {
	learners   profitLearnersSeed
	dimensions map[string][]profitSegmentSeed
	costSplit  []profitCostGroupSeed
	courses    []profitCourseSeed
	trend      profitTrendSeed
}

func (s profitabilitySeed) churnPPM() int64 {
	return int64(math.Round(s.learners.MonthlyChurn * 1_000_000))
}

var profitDimensionOrder = []string{
	"By Region",
	"By Curriculum",
	"By Subscription Plan",
	"By Channel",
}

func profitabilityFromExport(raw json.RawMessage) (profitabilitySeed, error) {
	var ops struct {
		Learners    profitLearnersSeed             `json:"learners"`
		Dimensions  map[string][]profitSegmentSeed `json:"dimensions"`
		CostSplit   []profitCostGroupSeed          `json:"costSplit"`
		Courses     []profitCourseSeed             `json:"courses"`
		ProfitTrend profitTrendSeed                `json:"profitTrend"`
	}
	if err := json.Unmarshal(raw, &ops); err != nil {
		return profitabilitySeed{}, fmt.Errorf("read profitability export: %w", err)
	}
	if ops.Learners.Paying <= 0 || ops.Learners.Months <= 0 {
		return profitabilitySeed{}, fmt.Errorf("profitability export has invalid learner metrics")
	}
	for _, dim := range profitDimensionOrder {
		if len(ops.Dimensions[dim]) == 0 {
			return profitabilitySeed{}, fmt.Errorf("profitability export missing dimension %q", dim)
		}
	}
	if len(ops.CostSplit) == 0 {
		return profitabilitySeed{}, fmt.Errorf("profitability export has no costSplit entries")
	}
	if len(ops.Courses) == 0 {
		return profitabilitySeed{}, fmt.Errorf("profitability export has no courses")
	}
	if len(ops.ProfitTrend.Labels) == 0 || len(ops.ProfitTrend.Labels) != len(ops.ProfitTrend.Revenue) || len(ops.ProfitTrend.Labels) != len(ops.ProfitTrend.Direct) {
		return profitabilitySeed{}, fmt.Errorf("profitability export has mismatched profitTrend lengths")
	}
	return profitabilitySeed{
		learners:   ops.Learners,
		dimensions: ops.Dimensions,
		costSplit:  ops.CostSplit,
		courses:    ops.Courses,
		trend:      ops.ProfitTrend,
	}, nil
}

func seedProfitability(ctx context.Context, pool *pgxpool.Pool, pages pagesExport) (int, error) {
	var cc struct {
		PlatformFinance struct {
			Ops json.RawMessage `json:"ops"`
		} `json:"platformFinance"`
	}
	if err := json.Unmarshal(pages.Pages["commandCenter"], &cc); err != nil || len(cc.PlatformFinance.Ops) == 0 {
		return 0, fmt.Errorf("the export has no commandCenter.platformFinance.ops: %v", err)
	}
	seed, err := profitabilityFromExport(cc.PlatformFinance.Ops)
	if err != nil {
		return 0, err
	}
	segmentCount := 0
	err = pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		for _, q := range []string{
			`DELETE FROM maple_profitability_dimensions`,
			`DELETE FROM maple_profitability_cost_splits`,
			`DELETE FROM maple_profitability_courses`,
			`DELETE FROM maple_profitability_trend`,
			`DELETE FROM maple_brought_forward WHERE page = 'profitability'`,
		} {
			if _, err := tx.Exec(ctx, q); err != nil {
				return err
			}
		}
		for _, dim := range profitDimensionOrder {
			for i, seg := range seed.dimensions[dim] {
				if _, err := tx.Exec(ctx, `
					INSERT INTO maple_profitability_dimensions
						(dimension, name, revenue_weight, direct_weight, learners_weight, sort_order)
					VALUES ($1, $2, $3, $4, $5, $6)`,
					dim, seg.Name, seg.Revenue, seg.Direct, seg.Learners, i+1); err != nil {
					return err
				}
				segmentCount++
			}
		}
		splitOrder := 0
		for _, grp := range seed.costSplit {
			for _, p := range grp.Parts {
				splitOrder++
				if _, err := tx.Exec(ctx, `
					INSERT INTO maple_profitability_cost_splits
						(account_code, name, amount, icon, sort_order)
					VALUES ($1, $2, $3, $4, $5)`,
					grp.Account, p.Name, p.Amount, p.Icon, splitOrder); err != nil {
					return err
				}
			}
		}
		for i, c := range seed.courses {
			if _, err := tx.Exec(ctx, `
				INSERT INTO maple_profitability_courses
					(name, learners, revenue, direct_ratio, sort_order)
				VALUES ($1, $2, $3, $4, $5)`,
				c.Name, c.Learners, c.Revenue, c.DirectRatio, i+1); err != nil {
				return err
			}
		}
		for i, lbl := range seed.trend.Labels {
			if _, err := tx.Exec(ctx, `
				INSERT INTO maple_profitability_trend
					(month_order, label, revenue_millions, direct_millions)
				VALUES ($1, $2, $3, $4)`,
				i+1, lbl, seed.trend.Revenue[i], seed.trend.Direct[i]); err != nil {
				return err
			}
		}
		for _, kv := range []struct {
			k string
			v int64
		}{
			{"learners_paying", seed.learners.Paying},
			{"learners_new_ytd", seed.learners.NewYtd},
			{"monthly_churn_ppm", seed.churnPPM()},
			{"ytd_months", seed.learners.Months},
		} {
			if _, err := tx.Exec(ctx, `
				INSERT INTO maple_brought_forward (page, measure, period, amount)
				VALUES ('profitability', $1, 'all', $2)`, kv.k, kv.v); err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		return 0, err
	}
	return segmentCount, nil
}
