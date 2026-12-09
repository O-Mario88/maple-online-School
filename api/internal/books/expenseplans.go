package books

import (
	"context"
	"fmt"
	"strings"
	"time"
	"unicode"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// The Corporate Expenses page's figures are its bills plus what it brought forward from before them
// (maple_brought_forward, page "expenses"): the year's count, spending and payments (period YYYY), what was still
// owed (period "all"), spending by category ("category:<name>", including "category:other" for spending the bills
// here have no category for), each month's spending (period YYYY-MM), and last year's spending by the same day
// ("spent_same_day", last year). The year's figures and the month bars are brought forward separately.

const (
	expensesPage = "expenses"
	// OtherCategory is spending brought forward without one of the page's categories.
	OtherCategory = "Other"
	salaries      = "Salaries & Benefits"
	// salaryWindowDays is how far back the month's salary bills are looked for.
	salaryWindowDays = 31
)

// MonthSpend is a month's spending and its budget.
type MonthSpend struct {
	Label     string `json:"label"`
	AmountUGX int64  `json:"amount_ugx"`
	BudgetUGX int64  `json:"budget_ugx"`
}

// RecurringBill is a bill Maple pays every month.
type RecurringBill struct {
	Name      string `json:"name"`
	AmountUGX int64  `json:"amount_ugx"`
	Badge     string `json:"badge"`
	Colour    string `json:"colour"`
}

// Recurring is what Maple pays every month: the recurring bills and the month's salaries.
type Recurring struct {
	MonthlyUGX int64           `json:"monthly_ugx"`
	Bills      []RecurringBill `json:"bills"`
}

// plans is what Maple stored beside its bills: figures brought forward, budgets, recurring bills, cost centres.
type plans struct {
	forward   forwardOf
	budgets   map[string]int64
	recurring []RecurringBill
	centres   []string
}

func loadPlans(ctx context.Context, q *dbgen.Queries) (plans, error) {
	forward, err := q.MapleBroughtForward(ctx, expensesPage)
	if err != nil {
		return plans{}, fmt.Errorf("brought forward: %w", err)
	}
	budgets, err := q.MapleExpenseBudgets(ctx)
	if err != nil {
		return plans{}, fmt.Errorf("budgets: %w", err)
	}
	recurring, err := q.MapleRecurringExpenses(ctx)
	if err != nil {
		return plans{}, fmt.Errorf("recurring bills: %w", err)
	}
	centres, err := q.MapleCostCentres(ctx)
	if err != nil {
		return plans{}, fmt.Errorf("cost centres: %w", err)
	}
	p := plans{forward: forwardFrom(forward), budgets: map[string]int64{}, recurring: make([]RecurringBill, 0, len(recurring)), centres: centres}
	for _, b := range budgets {
		p.budgets[b.Period] = b.AmountUgx
	}
	for _, r := range recurring {
		p.recurring = append(p.recurring, RecurringBill{Name: r.Name, AmountUGX: r.AmountUgx, Badge: r.Badge, Colour: r.Colour})
	}
	return p, nil
}

// RecordedExpenses is the Corporate Expenses page counted from Maple's bills alone, as of today, before anything
// brought forward: the design seeder brings forward the rest of the sample's figures from it.
func RecordedExpenses(ctx context.Context, pool *pgxpool.Pool, today time.Time) (Expenses, error) {
	return recordedExpenses(ctx, dbgen.New(pool), today)
}

// CategoryKey is a category's brought-forward measure: "Cloud & Infra" is "category:cloud-infra".
func CategoryKey(category string) string { return categoryKey(category) }

// categoryKey is a category's brought-forward measure: "Cloud & Infra" is "category:cloud-infra".
func categoryKey(category string) string {
	var b strings.Builder
	dash := false
	for _, r := range strings.ToLower(category) {
		if unicode.IsLetter(r) {
			b.WriteRune(r)
			dash = false
			continue
		}
		if !dash && b.Len() > 0 {
			b.WriteByte('-')
			dash = true
		}
	}
	return "category:" + strings.TrimSuffix(b.String(), "-")
}

// withPlans adds what the page brought forward, the budgets and the recurring bills to the bills' own figures.
func withPlans(out Expenses, p plans, today time.Time) Expenses {
	year, lastYear := today.Format("2006"), today.AddDate(-1, 0, 0).Format("2006")
	f := p.forward
	out.Year.Count += int(f.get("count", year))
	out.Year.Spent += f.get("spent", year)
	out.Year.Paid += f.get("paid", year)
	out.Year.Budget = p.budgets[year]
	out.Year.SpentLastYear = f.get("spent_same_day", lastYear)
	out.Payable = Payable{
		Total: out.Payable.Total + f.get("payable", "all"), Overdue: out.Payable.Overdue + f.get("overdue", "all"),
		DueWeek: out.Payable.DueWeek + f.get("due_week", "all"), DueMonth: out.Payable.DueMonth + f.get("due_month", "all"),
	}
	categories := make([]Amount, 0, len(out.ByCategory)+1)
	for _, c := range out.ByCategory {
		categories = append(categories, Amount{Label: c.Label, AmountUGX: c.AmountUGX + f.get(categoryKey(c.Label), year)})
	}
	if other := f.get(categoryKey(OtherCategory), year); other > 0 {
		categories = append(categories, Amount{Label: OtherCategory, AmountUGX: other})
	}
	out.ByCategory = categories
	months := make([]MonthSpend, 0, len(out.ByMonth))
	for _, m := range out.ByMonth {
		months = append(months, MonthSpend{Label: m.Label, AmountUGX: m.AmountUGX + f.get("spent", m.Label), BudgetUGX: p.budgets[m.Label]})
	}
	out.ByMonth = months
	out.Recurring = recurringOf(out.Expenses, p.recurring, today)
	out.CostCentres = costCentres(p.centres, out.Expenses)
	return out
}

// recurringOf is the active recurring bills plus the salary bills recorded in the last month, which recur too.
func recurringOf(list []Expense, bills []RecurringBill, today time.Time) Recurring {
	r := Recurring{Bills: bills}
	for _, b := range bills {
		r.MonthlyUGX += b.AmountUGX
	}
	since := today.AddDate(0, 0, -salaryWindowDays)
	for _, e := range list {
		recorded, err := time.Parse(time.DateOnly, e.RecordedOn)
		if err != nil || e.Category != salaries || e.Status == "rejected" || recorded.Before(since) || recorded.After(today) {
			continue
		}
		r.MonthlyUGX += e.AmountUGX
	}
	return r
}

// costCentres is Maple's cost centres in order, then any other a bill already uses.
func costCentres(stored []string, list []Expense) []string {
	out := append([]string{}, stored...)
	seen := map[string]bool{}
	for _, c := range stored {
		seen[c] = true
	}
	for _, e := range list {
		if !seen[e.CostCentre] {
			seen[e.CostCentre] = true
			out = append(out, e.CostCentre)
		}
	}
	return out
}
