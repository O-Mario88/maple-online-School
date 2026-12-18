package main

import (
	"context"
	"encoding/json"
	"fmt"
	"math"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// Maple Command › Finance › Revenue Recognition & Deferred Revenue (commandCenter.platformFinance.revenue):
// stores the sample recognition schedules, default recognition rules, upcoming recognition milestones,
// and brought-forward platform totals, roll-forward position and 10-month trend in maple_brought_forward
// under page = 'recognition'.

type recognitionSeed struct {
	today    string
	items    []recItemSeed
	totals   recTotalsSeed
	position recPositionSeed
	trend    recTrendSeed
	upcoming []recUpcomingSeed
}

type recItemSeed struct {
	id        string
	customer  string
	ref       string
	revType   string
	total     int64
	cash      int64
	method    string
	start     string
	periods   int
	delivered bool
	cancelled string
}

// recognitionDesignChanges are the design's YTD changes on last year (Cash Received, Revenue
// Earned). The books start this year, so last year's figures are stored brought forward,
// chosen so this year's totals give those changes.
var recognitionDesignChanges = map[string]float64{"cash": 0.148, "earned": 0.121}

func recognitionLastYear(t recTotalsSeed) map[string]int64 {
	now := map[string]int64{"cash": t.cash, "earned": t.earned}
	out := map[string]int64{}
	for m, d := range recognitionDesignChanges {
		out[m] = int64(math.Round(float64(now[m]) / (1 + d)))
	}
	return out
}

type recTotalsSeed struct {
	cash        int64
	earned      int64
	deferred    int64
	month       int64
	adjustments int64
	records     int64
}

type recPositionSeed struct {
	opening       int64
	prepayments   int64
	recognized    int64
	cancellations int64
}

type recTrendSeed struct {
	labels   []string
	cash     []float64
	earned   []float64
	deferred []float64
}

type recUpcomingSeed struct {
	period string
	amount int64
}

func recMonthsElapsed(start, asOf string) int {
	t1, err1 := time.Parse("2006-01-02", start)
	t2, err2 := time.Parse("2006-01-02", asOf)
	if err1 != nil || err2 != nil {
		return 0
	}
	lastDay := time.Date(t2.Year(), t2.Month()+1, 0, 0, 0, 0, 0, time.UTC).Day()
	n := (t2.Year()-t1.Year())*12 + int(t2.Month()-t1.Month())
	if t2.Day() == lastDay {
		n++
	}
	if n < 0 {
		return 0
	}
	return n
}

func recItemEval(it recItemSeed, asOf string) (recognized, deferred, reversed int64) {
	evalAt := asOf
	if it.cancelled != "" {
		evalAt = it.cancelled
	}
	switch it.method {
	case "delivery":
		if it.delivered {
			recognized = it.total
		}
	case "straight":
		done := min(it.periods, recMonthsElapsed(it.start, evalAt))
		recognized = int64(math.Round(float64(it.total*int64(done)) / float64(it.periods)))
	default:
		t1, err1 := time.Parse("2006-01-02", it.start)
		t2, err2 := time.Parse("2006-01-02", evalAt)
		done := 0
		if err1 == nil && err2 == nil {
			weeks := int(math.Floor(t2.Sub(t1).Hours() / (24 * 7)))
			done = max(0, min(it.periods, weeks))
		}
		recognized = int64(math.Round(float64(it.total*int64(done)) / float64(it.periods)))
	}
	if it.cancelled != "" {
		return recognized, 0, it.total - recognized
	}
	return recognized, it.total - recognized, 0
}

func recognitionFromExport(raw json.RawMessage) (recognitionSeed, error) {
	var rev struct {
		Today    string `json:"TODAY"`
		RecItems []struct {
			ID        string `json:"id"`
			Customer  string `json:"customer"`
			Ref       string `json:"ref"`
			Type      string `json:"type"`
			Total     int64  `json:"total"`
			Cash      int64  `json:"cash"`
			Method    string `json:"method"`
			Start     string `json:"start"`
			Periods   int    `json:"periods"`
			Delivered bool   `json:"delivered"`
			Cancelled string `json:"cancelled"`
		} `json:"recItems"`
		RecTotals struct {
			Cash        int64 `json:"cash"`
			Earned      int64 `json:"earned"`
			Deferred    int64 `json:"deferred"`
			Month       int64 `json:"month"`
			Adjustments int64 `json:"adjustments"`
			Records     int64 `json:"records"`
		} `json:"recTotals"`
		Position struct {
			Opening       int64 `json:"opening"`
			Prepayments   int64 `json:"prepayments"`
			Recognized    int64 `json:"recognized"`
			Cancellations int64 `json:"cancellations"`
		} `json:"position"`
		RecTrend struct {
			Labels   []string  `json:"labels"`
			Cash     []float64 `json:"cash"`
			Earned   []float64 `json:"earned"`
			Deferred []float64 `json:"deferred"`
		} `json:"recTrend"`
		Upcoming []struct {
			Date   string `json:"date"`
			Amount int64  `json:"amount"`
		} `json:"upcoming"`
	}
	if err := json.Unmarshal(raw, &rev); err != nil {
		return recognitionSeed{}, fmt.Errorf("read recognition export: %w", err)
	}
	if len(rev.RecItems) == 0 {
		return recognitionSeed{}, fmt.Errorf("recognition export has no items")
	}
	out := recognitionSeed{
		today: rev.Today,
		totals: recTotalsSeed{
			cash: rev.RecTotals.Cash, earned: rev.RecTotals.Earned, deferred: rev.RecTotals.Deferred,
			month: rev.RecTotals.Month, adjustments: rev.RecTotals.Adjustments, records: rev.RecTotals.Records,
		},
		position: recPositionSeed{
			opening: rev.Position.Opening, prepayments: rev.Position.Prepayments,
			recognized: rev.Position.Recognized, cancellations: rev.Position.Cancellations,
		},
		trend: recTrendSeed{
			labels: rev.RecTrend.Labels, cash: rev.RecTrend.Cash, earned: rev.RecTrend.Earned, deferred: rev.RecTrend.Deferred,
		},
	}
	for _, it := range rev.RecItems {
		out.items = append(out.items, recItemSeed{
			id: it.ID, customer: it.Customer, ref: it.Ref, revType: it.Type,
			total: it.Total, cash: it.Cash, method: it.Method, start: it.Start,
			periods: it.Periods, delivered: it.Delivered, cancelled: it.Cancelled,
		})
	}
	for _, u := range rev.Upcoming {
		d, err := time.Parse("Jan 2, 2006", u.Date)
		if err != nil {
			return recognitionSeed{}, fmt.Errorf("upcoming date %q: %w", u.Date, err)
		}
		out.upcoming = append(out.upcoming, recUpcomingSeed{period: d.Format("2006-01"), amount: u.Amount})
	}
	return out, nil
}

func seedRecognition(ctx context.Context, pool *pgxpool.Pool, pages pagesExport) (int, error) {
	var cc struct {
		PlatformFinance struct {
			Revenue json.RawMessage `json:"revenue"`
		} `json:"platformFinance"`
	}
	if err := json.Unmarshal(pages.Pages["commandCenter"], &cc); err != nil || len(cc.PlatformFinance.Revenue) == 0 {
		return 0, fmt.Errorf("the export has no commandCenter.platformFinance.revenue: %v", err)
	}
	seed, err := recognitionFromExport(cc.PlatformFinance.Revenue)
	if err != nil {
		return 0, err
	}

	err = pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `DELETE FROM maple_recognition_events`); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `DELETE FROM maple_recognition_items`); err != nil {
			return err
		}

		var sampleEarned, sampleDeferred, sampleReversed int64
		for i, it := range seed.items {
			var cancelPtr *string
			if it.cancelled != "" {
				c := it.cancelled
				cancelPtr = &c
			}
			_, err := tx.Exec(ctx, `
				INSERT INTO maple_recognition_items (
					code, customer, customer_ref, revenue_type, total_ugx, cash_ugx,
					method, start_on, periods, delivered, cancelled_on, position
				) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
				it.id, it.customer, it.ref, it.revType, it.total, it.cash,
				it.method, it.start, it.periods, it.delivered, cancelPtr, i)
			if err != nil {
				return fmt.Errorf("insert recognition item %s: %w", it.id, err)
			}
			e, d, r := recItemEval(it, seed.today)
			sampleEarned += e
			sampleDeferred += d
			sampleReversed += r
		}

		_, err = tx.Exec(ctx, `
			INSERT INTO maple_recognition_rules (id, subscriptions, courses, commissions)
			VALUES (1, 'Straight-line over contract', 'Over access period', 'At service delivery')
			ON CONFLICT (id) DO UPDATE SET
				subscriptions = EXCLUDED.subscriptions,
				courses = EXCLUDED.courses,
				commissions = EXCLUDED.commissions,
				updated_at = now()`)
		if err != nil {
			return fmt.Errorf("upsert recognition rules: %w", err)
		}

		if _, err := tx.Exec(ctx, `DELETE FROM maple_brought_forward WHERE page = 'recognition'`); err != nil {
			return err
		}
		putBF := func(measure, period string, val int64) error {
			_, err := tx.Exec(ctx, `
				INSERT INTO maple_brought_forward (page, measure, period, amount)
				VALUES ('recognition', $1, $2, $3)`, measure, period, val)
			return err
		}

		for _, kv := range []struct {
			m string
			v int64
		}{
			{"cash", seed.totals.cash},
			{"earned", seed.totals.earned - sampleEarned},
			{"deferred", seed.totals.deferred - sampleDeferred},
			{"month", seed.totals.month},
			{"adjustments", seed.totals.adjustments - sampleReversed},
			{"records", seed.totals.records - int64(len(seed.items))},
			{"pos_opening", seed.position.opening},
			{"pos_prepayments", seed.position.prepayments},
			{"pos_recognized", seed.position.recognized - sampleEarned},
			{"pos_cancellations", seed.position.cancellations - sampleReversed},
		} {
			if err := putBF(kv.m, "all", kv.v); err != nil {
				return err
			}
		}

		for m, v := range recognitionLastYear(seed.totals) {
			if err := putBF("previous:"+m, "all", v); err != nil {
				return err
			}
		}

		for i, lbl := range seed.trend.labels {
			period, ok := arMonthPeriod[lbl]
			if !ok || i >= len(seed.trend.cash) || i >= len(seed.trend.earned) || i >= len(seed.trend.deferred) {
				continue
			}
			if err := putBF("trend_cash", period, int64(math.Round(seed.trend.cash[i]))); err != nil {
				return err
			}
			if err := putBF("trend_earned", period, int64(math.Round(seed.trend.earned[i]))); err != nil {
				return err
			}
			if err := putBF("trend_deferred", period, int64(math.Round(seed.trend.deferred[i]))); err != nil {
				return err
			}
		}
		for _, u := range seed.upcoming {
			if err := putBF("upcoming", u.period, u.amount); err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		return 0, err
	}
	return len(seed.items), nil
}
