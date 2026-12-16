package main

import (
	"context"
	"encoding/json"
	"fmt"
	"math"
	"regexp"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/books"
)

// The design's Corporate Expenses page shows more than its eight bills: the year's budget and a budget line for each
// month (maple_expense_budgets), the bills that recur every month (maple_recurring_expenses), the cost centres a bill
// can go to (maple_cost_centres), and the company's figures for the year. Those figures are stored as what the page
// brings forward (maple_brought_forward, page "expenses"): the sample's figure less what the bills already count,
// never below nothing, except a month's bar, which carries the difference either way. The sample's months move on by
// as many months as its today is before the seed's.

type recurringSample struct {
	Name   string
	Amount int64
	Badge  string
	Colour string
}

type expensePlans struct {
	Budgets   map[string]int64
	Recurring []recurringSample
	Centres   []string
	// Figures is the sample's figure for each period ("YYYY", "YYYY-MM" or "all") and measure.
	Figures map[string]map[string]int64
}

var (
	hexColour   = regexp.MustCompile(`^#[0-9A-Fa-f]{6}$`)
	monthByName = map[string]time.Month{"Jan": 1, "Feb": 2, "Mar": 3, "Apr": 4, "May": 5, "Jun": 6, "Jul": 7, "Aug": 8, "Sep": 9, "Oct": 10, "Nov": 11, "Dec": 12}
)

const million = 1_000_000

type corporateSample struct {
	Today       string   `json:"TODAY"`
	CostCentres []string `json:"costCentres"`
	ExpStats    []struct {
		Delta string `json:"delta"`
		Down  bool   `json:"down"`
	} `json:"expStats"`
	ExpTotals struct {
		Count  int64 `json:"count"`
		Spent  int64 `json:"spent"`
		Paid   int64 `json:"paid"`
		Budget int64 `json:"budget"`
		AP     struct {
			Total    int64 `json:"total"`
			Overdue  int64 `json:"overdue"`
			DueWeek  int64 `json:"dueWeek"`
			DueMonth int64 `json:"dueMonth"`
		} `json:"ap"`
	} `json:"expTotals"`
	ExpByCategory []struct {
		Label string `json:"label"`
		Value int64  `json:"value"`
	} `json:"expByCategory"`
	ExpTrend struct {
		Labels []string  `json:"labels"`
		Actual []float64 `json:"actual"`
		Budget []float64 `json:"budget"`
	} `json:"expTrend"`
	Recurring []struct {
		Name   string `json:"name"`
		Amount int64  `json:"amount"`
		Badge  string `json:"badge"`
		Color  string `json:"color"`
	} `json:"recurring"`
}

// expensePlansFromExport reads the sample's budgets, recurring bills, cost centres and figures.
func expensePlansFromExport(pages pagesExport, now time.Time) (expensePlans, error) {
	var center struct {
		PlatformFinance struct {
			Corporate corporateSample `json:"corporate"`
		} `json:"platformFinance"`
	}
	if err := json.Unmarshal(pages.Pages["commandCenter"], &center); err != nil {
		return expensePlans{}, fmt.Errorf("read the sample command centre: %w", err)
	}
	c := center.PlatformFinance.Corporate
	sampleToday, err := time.Parse(time.DateOnly, c.Today)
	if err != nil {
		return expensePlans{}, fmt.Errorf("the sample's today %q: %w", c.Today, err)
	}
	today := now.In(eat)
	year, lastYear := today.Format("2006"), today.AddDate(-1, 0, 0).Format("2006")
	p := expensePlans{Budgets: map[string]int64{}, Centres: c.CostCentres, Figures: map[string]map[string]int64{
		year:  {"count": c.ExpTotals.Count, "spent": c.ExpTotals.Spent, "paid": c.ExpTotals.Paid},
		"all": {"payable": c.ExpTotals.AP.Total, "overdue": c.ExpTotals.AP.Overdue, "due_week": c.ExpTotals.AP.DueWeek, "due_month": c.ExpTotals.AP.DueMonth},
	}}
	if c.ExpTotals.Budget > 0 {
		p.Budgets[year] = c.ExpTotals.Budget
	}
	if len(c.ExpStats) > 0 && c.ExpStats[0].Delta != "" {
		last, err := lastYearsSpending(c.ExpTotals.Spent, c.ExpStats[0].Delta, c.ExpStats[0].Down)
		if err != nil {
			return expensePlans{}, err
		}
		p.Figures[lastYear] = map[string]int64{"spent_same_day": last}
	}
	for _, x := range c.ExpByCategory {
		key, err := sampleCategoryKey(x.Label)
		if err != nil {
			return expensePlans{}, err
		}
		p.Figures[year][key] += x.Value
	}
	if err := p.addMonths(c, sampleToday, today); err != nil {
		return expensePlans{}, err
	}
	for _, r := range c.Recurring {
		if r.Name == "" || r.Amount <= 0 || r.Badge == "" || !hexColour.MatchString(r.Color) {
			return expensePlans{}, fmt.Errorf("recurring bill %q is not whole", r.Name)
		}
		p.Recurring = append(p.Recurring, recurringSample{Name: r.Name, Amount: r.Amount, Badge: r.Badge, Colour: r.Color})
	}
	return p, nil
}

// addMonths reads the trend's month bars and budgets, moved on to the seed's months.
func (p *expensePlans) addMonths(c corporateSample, sampleToday, today time.Time) error {
	t := c.ExpTrend
	if len(t.Actual) != len(t.Labels) || len(t.Budget) != len(t.Labels) {
		return fmt.Errorf("the expense trend has %d months, %d bars and %d budgets", len(t.Labels), len(t.Actual), len(t.Budget))
	}
	shift := (today.Year()-sampleToday.Year())*12 + int(today.Month()) - int(sampleToday.Month())
	for i, label := range t.Labels {
		m, ok := monthByName[label]
		if !ok {
			return fmt.Errorf("the expense trend's month %q", label)
		}
		period := time.Date(sampleToday.Year(), m, 1, 0, 0, 0, 0, time.UTC).AddDate(0, shift, 0).Format("2006-01")
		p.Figures[period] = map[string]int64{"spent": int64(math.Round(t.Actual[i] * million))}
		p.Budgets[period] = int64(math.Round(t.Budget[i] * million))
	}
	return nil
}

// lastYearsSpending is what was spent by the same day last year, from this year's spending and its change ("12.8%").
func lastYearsSpending(spent int64, delta string, down bool) (int64, error) {
	pct, err := strconv.ParseFloat(strings.TrimSuffix(strings.TrimSpace(delta), "%"), 64)
	if err != nil {
		return 0, fmt.Errorf("the spending change %q: %w", delta, err)
	}
	if down {
		pct = -pct
	}
	return int64(math.Round(float64(spent) / (1 + pct/100))), nil
}

// sampleCategoryKey maps the design's names ("Cloud & Infrastructure") to the API's categories ("Cloud & Infra").
func sampleCategoryKey(label string) (string, error) {
	if label == books.OtherCategory {
		return books.CategoryKey(books.OtherCategory), nil
	}
	for _, c := range books.Categories {
		if strings.HasPrefix(label, c) {
			return books.CategoryKey(c), nil
		}
	}
	return "", fmt.Errorf("the sample's spending category %q", label)
}

// expenseRecordFigures keys what the bills count like the sample's figures.
func expenseRecordFigures(rec books.Expenses, year string) map[string]map[string]int64 {
	out := map[string]map[string]int64{
		year:  {"count": int64(rec.Year.Count), "spent": rec.Year.Spent, "paid": rec.Year.Paid},
		"all": {"payable": rec.Payable.Total, "overdue": rec.Payable.Overdue, "due_week": rec.Payable.DueWeek, "due_month": rec.Payable.DueMonth},
	}
	for _, c := range rec.ByCategory {
		out[year][books.CategoryKey(c.Label)] = c.AmountUGX
	}
	for _, m := range rec.ByMonth {
		out[m.Label] = map[string]int64{"spent": m.AmountUGX}
	}
	return out
}

// seedExpensePlans stores the budgets, recurring bills and cost centres, and brings forward the sample's figures
// less what the bills count. It runs after the bills are stored.
func seedExpensePlans(ctx context.Context, pool *pgxpool.Pool, pages pagesExport, now time.Time) error {
	p, err := expensePlansFromExport(pages, now)
	if err != nil {
		return err
	}
	y, m, d := now.In(eat).Date()
	today := time.Date(y, m, d, 0, 0, 0, 0, time.UTC)
	rec, err := books.RecordedExpenses(ctx, pool, today)
	if err != nil {
		return fmt.Errorf("count the bills: %w", err)
	}
	records := expenseRecordFigures(rec, today.Format("2006"))
	return pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		for period, amount := range p.Budgets {
			if _, err := tx.Exec(ctx, `INSERT INTO maple_expense_budgets (period, amount_ugx) VALUES ($1, $2)
				ON CONFLICT (period) DO UPDATE SET amount_ugx = EXCLUDED.amount_ugx`, period, amount); err != nil {
				return fmt.Errorf("budget %s: %w", period, err)
			}
		}
		for i, r := range p.Recurring {
			if _, err := tx.Exec(ctx, `INSERT INTO maple_recurring_expenses (name, amount_ugx, badge, colour, position, active)
				VALUES ($1, $2, $3, $4, $5, true)
				ON CONFLICT (name) DO UPDATE SET amount_ugx = EXCLUDED.amount_ugx, badge = EXCLUDED.badge,
					colour = EXCLUDED.colour, position = EXCLUDED.position, active = true`, r.Name, r.Amount, r.Badge, r.Colour, i+1); err != nil {
				return fmt.Errorf("recurring bill %s: %w", r.Name, err)
			}
		}
		for i, c := range p.Centres {
			if _, err := tx.Exec(ctx, `INSERT INTO maple_cost_centres (name, position) VALUES ($1, $2)
				ON CONFLICT (name) DO UPDATE SET position = EXCLUDED.position`, c, i+1); err != nil {
				return fmt.Errorf("cost centre %s: %w", c, err)
			}
		}
		if _, err := tx.Exec(ctx, `DELETE FROM maple_brought_forward WHERE page = 'expenses'`); err != nil {
			return fmt.Errorf("clear what expenses brought forward: %w", err)
		}
		for period, sample := range p.Figures {
			for measure, amount := range expenseForward(period, sample, records[period]) {
				if amount == 0 {
					continue
				}
				if _, err := tx.Exec(ctx, `INSERT INTO maple_brought_forward (page, measure, period, amount) VALUES ('expenses', $1, $2, $3)`,
					measure, period, amount); err != nil {
					return fmt.Errorf("bring forward %s %s: %w", measure, period, err)
				}
			}
		}
		return nil
	})
}

// expenseForward is what a period brings forward. A month's bar is the sample's own figure, so it carries the
// difference either way (the sample's October bar is less than its October bills); the year and the payables never
// go below nothing.
func expenseForward(period string, sample, records map[string]int64) map[string]int64 {
	if len(period) != len("2006-01") {
		return broughtForward(sample, records)
	}
	out := make(map[string]int64, len(sample))
	for k, v := range sample {
		out[k] = v - records[k]
	}
	return out
}
