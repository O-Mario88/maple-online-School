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

// Maple Command › Finance › Enterprise Accounts Receivable (commandCenter.platformFinance.revenue):
// stores the sample institutional receivables, payment promises, collection activity, and the
// platform brought-forward balances & 10-month trend in maple_brought_forward (page = 'receivables').

type receivablesSeed struct {
	today       string
	receivables []receivableRowSeed
	commitments []commitmentSeed
	activity    []arActivitySeed
	totals      arTotalsSeed
	trend       arTrendSeed
	activeValue int64
}

type receivableRowSeed struct {
	id            string
	institution   string
	plan          string
	contractValue int64
	invoiced      int64
	paid          int64
	oldestDue     string
}

type commitmentSeed struct {
	id           string
	receivable   string
	amount       int64
	due          string
	kept         bool
	brokenBefore bool
}

type arActivitySeed struct {
	text string
	when string
}

type arTotalsSeed struct {
	total     int64
	current   int64
	days3160  int64
	days6190  int64
	over90    int64
	contracts int64
}

type arTrendSeed struct {
	labels      []string
	balance     []float64
	collections []float64
}

var arMonthPeriod = map[string]string{
	"Jan": "2026-01", "Feb": "2026-02", "Mar": "2026-03", "Apr": "2026-04", "May": "2026-05",
	"Jun": "2026-06", "Jul": "2026-07", "Aug": "2026-08", "Sep": "2026-09", "Oct": "2026-10",
	"Nov": "2026-11", "Dec": "2026-12",
}

func receivablesFromExport(raw json.RawMessage) (receivablesSeed, error) {
	var rev struct {
		Today       string `json:"TODAY"`
		Receivables []struct {
			ID            string `json:"id"`
			Institution   string `json:"institution"`
			Plan          string `json:"plan"`
			ContractValue int64  `json:"contractValue"`
			Invoiced      int64  `json:"invoiced"`
			Paid          int64  `json:"paid"`
			OldestDue     string `json:"oldestDue"`
		} `json:"receivables"`
		Commitments []struct {
			ID           string `json:"id"`
			Receivable   string `json:"receivable"`
			Amount       int64  `json:"amount"`
			Due          string `json:"due"`
			Kept         bool   `json:"kept"`
			BrokenBefore bool   `json:"brokenBefore"`
		} `json:"commitments"`
		ArTotals struct {
			Total     int64 `json:"total"`
			Current   int64 `json:"Current"`
			Days3160  int64 `json:"31 – 60 Days"`
			Days6190  int64 `json:"61 – 90 Days"`
			Over90    int64 `json:"> 90 Days"`
			Contracts int64 `json:"contracts"`
		} `json:"arTotals"`
		ArTrend struct {
			Labels      []string  `json:"labels"`
			Balance     []float64 `json:"balance"`
			Collections []float64 `json:"collections"`
		} `json:"arTrend"`
		ArActivity []struct {
			Text string `json:"text"`
			When string `json:"when"`
		} `json:"arActivity"`
	}
	if err := json.Unmarshal(raw, &rev); err != nil {
		return receivablesSeed{}, fmt.Errorf("read receivables export: %w", err)
	}
	if len(rev.Receivables) == 0 {
		return receivablesSeed{}, fmt.Errorf("receivables export has no rows")
	}
	out := receivablesSeed{
		today: rev.Today,
		totals: arTotalsSeed{
			total:     rev.ArTotals.Total,
			current:   rev.ArTotals.Current,
			days3160:  rev.ArTotals.Days3160,
			days6190:  rev.ArTotals.Days6190,
			over90:    rev.ArTotals.Over90,
			contracts: rev.ArTotals.Contracts,
		},
		trend: arTrendSeed{
			labels:      rev.ArTrend.Labels,
			balance:     rev.ArTrend.Balance,
			collections: rev.ArTrend.Collections,
		},
		activeValue: 8_760_000_000,
	}
	for _, r := range rev.Receivables {
		out.receivables = append(out.receivables, receivableRowSeed{
			id: r.ID, institution: r.Institution, plan: r.Plan,
			contractValue: r.ContractValue, invoiced: r.Invoiced, paid: r.Paid, oldestDue: r.OldestDue,
		})
	}
	for _, c := range rev.Commitments {
		out.commitments = append(out.commitments, commitmentSeed{
			id: c.ID, receivable: c.Receivable, amount: c.Amount, due: c.Due,
			kept: c.Kept, brokenBefore: c.BrokenBefore,
		})
	}
	for _, a := range rev.ArActivity {
		out.activity = append(out.activity, arActivitySeed{text: a.Text, when: a.When})
	}
	return out, nil
}

func arBucketKey(invoiced, paid int64, oldestDue, today string) string {
	if invoiced <= paid {
		return "current"
	}
	t1, err1 := time.Parse("2006-01-02", today)
	t2, err2 := time.Parse("2006-01-02", oldestDue)
	if err1 != nil || err2 != nil {
		return "current"
	}
	days := int(math.Round(t1.Sub(t2).Hours() / 24))
	switch {
	case days <= 30:
		return "current"
	case days <= 60:
		return "days_31_60"
	case days <= 90:
		return "days_61_90"
	default:
		return "days_over_90"
	}
}

func seedReceivables(ctx context.Context, pool *pgxpool.Pool, pages pagesExport, now time.Time) (int, error) {
	var cc struct {
		PlatformFinance struct {
			Revenue json.RawMessage `json:"revenue"`
		} `json:"platformFinance"`
	}
	if err := json.Unmarshal(pages.Pages["commandCenter"], &cc); err != nil || len(cc.PlatformFinance.Revenue) == 0 {
		return 0, fmt.Errorf("the export has no commandCenter.platformFinance.revenue: %v", err)
	}
	seed, err := receivablesFromExport(cc.PlatformFinance.Revenue)
	if err != nil {
		return 0, err
	}

	err = pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `DELETE FROM maple_ar_activity`); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `DELETE FROM maple_ar_commitments`); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `DELETE FROM maple_receivables`); err != nil {
			return err
		}

		idByNumber := make(map[string]int64, len(seed.receivables))
		sampleBuckets := map[string]int64{"current": 0, "days_31_60": 0, "days_61_90": 0, "days_over_90": 0}
		var sampleTotal int64

		for i, r := range seed.receivables {
			var id int64
			err := tx.QueryRow(ctx, `
				INSERT INTO maple_receivables (contract_number, institution, plan, contract_value_ugx, invoiced_ugx, paid_ugx, oldest_due, position)
				VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
				RETURNING id`,
				r.id, r.institution, r.plan, r.contractValue, r.invoiced, r.paid, r.oldestDue, i).Scan(&id)
			if err != nil {
				return fmt.Errorf("insert receivable %s: %w", r.id, err)
			}
			idByNumber[r.id] = id
			bal := max(int64(0), r.invoiced-r.paid)
			sampleTotal += bal
			sampleBuckets[arBucketKey(r.invoiced, r.paid, r.oldestDue, seed.today)] += bal
		}

		for _, c := range seed.commitments {
			rid, ok := idByNumber[c.receivable]
			if !ok {
				continue
			}
			if _, err := tx.Exec(ctx, `
				INSERT INTO maple_ar_commitments (code, receivable_id, amount_ugx, due_on, kept, broken_before)
				VALUES ($1, $2, $3, $4, $5, $6)`,
				c.id, rid, c.amount, c.due, c.kept, c.brokenBefore); err != nil {
				return fmt.Errorf("insert commitment %s: %w", c.id, err)
			}
		}

		for i, a := range seed.activity {
			kind := "payment"
			if len(a.text) > 0 {
				switch {
				case len(a.text) >= 15 && a.text[:15] == "Payment promise":
					kind = "promise"
				case len(a.text) >= 8 && a.text[:8] == "Reminder":
					kind = "reminder"
				case len(a.text) >= 9 && a.text[:9] == "Follow-up":
					kind = "followup"
				}
			}
			at := now.Add(-time.Duration(i+1) * time.Hour)
			if _, err := tx.Exec(ctx, `
				INSERT INTO maple_ar_activity (kind, text, when_label, at)
				VALUES ($1, $2, $3, $4)`,
				kind, a.text, a.when, at); err != nil {
				return fmt.Errorf("insert ar activity: %w", err)
			}
		}

		if _, err := tx.Exec(ctx, `DELETE FROM maple_brought_forward WHERE page = 'receivables'`); err != nil {
			return err
		}
		putBF := func(measure, period string, val int64) error {
			_, err := tx.Exec(ctx, `
				INSERT INTO maple_brought_forward (page, measure, period, amount)
				VALUES ('receivables', $1, $2, $3)`, measure, period, val)
			return err
		}
		// Store pre-record brought-forward deltas so live records + brought_forward = platform totals.
		for _, kv := range []struct {
			m string
			v int64
		}{
			{"total", seed.totals.total - sampleTotal},
			{"current", seed.totals.current - sampleBuckets["current"]},
			{"days_31_60", seed.totals.days3160 - sampleBuckets["days_31_60"]},
			{"days_61_90", seed.totals.days6190 - sampleBuckets["days_61_90"]},
			{"days_over_90", seed.totals.over90 - sampleBuckets["days_over_90"]},
			{"contracts", seed.totals.contracts - int64(len(seed.receivables))},
			{"active_value_ugx", seed.activeValue},
		} {
			if err := putBF(kv.m, "all", kv.v); err != nil {
				return err
			}
		}
		for i, lbl := range seed.trend.labels {
			period, ok := arMonthPeriod[lbl]
			if !ok || i >= len(seed.trend.balance) || i >= len(seed.trend.collections) {
				continue
			}
			// Store billions * 1000 (millions of UGX) as integer.
			if err := putBF("trend_balance", period, int64(math.Round(seed.trend.balance[i]*1000))); err != nil {
				return err
			}
			if err := putBF("trend_collections", period, int64(math.Round(seed.trend.collections[i]*1000))); err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		return 0, err
	}
	return len(seed.receivables), nil
}
