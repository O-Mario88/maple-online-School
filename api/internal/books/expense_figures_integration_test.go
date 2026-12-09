package books_test

import (
	"context"
	"net/http"
	"testing"
	"time"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

// The Corporate Expenses page counts its figures from Maple's bills plus what it brought forward from before them
// (maple_brought_forward, page "expenses"), against the budget Maple set (maple_expense_budgets), with the bills
// that recur every month (maple_recurring_expenses) and the cost centres bills go to (maple_cost_centres).

func expensePage(t *testing.T, w *testkit.World, admin int64) map[string]any {
	t.Helper()
	code, page := w.Call(admin, http.MethodGet, expensesPath, nil)
	if code != http.StatusOK {
		t.Fatalf("expenses: %d %v", code, page)
	}
	return page
}

func num(m map[string]any, key string) int64 {
	v, _ := m[key].(float64)
	return int64(v)
}

func amountOf(list []any, label string) (int64, bool) {
	for _, x := range list {
		if a := x.(map[string]any); a["label"] == label {
			return num(a, "amount_ugx"), true
		}
	}
	return 0, false
}

// planned stores brought-forward figures, budgets, recurring bills and a cost centre, and removes them afterwards.
func planned(t *testing.T, w *testkit.World, today time.Time) {
	t.Helper()
	ctx := context.Background()
	year := today.Format("2006")
	lastYear := today.AddDate(-1, 0, 0).Format("2006")
	month := today.Format("2006-01")
	exec := func(sql string, args ...any) {
		if _, err := w.Pool.Exec(ctx, sql, args...); err != nil {
			t.Fatalf("%s: %v", sql, err)
		}
	}
	t.Cleanup(func() {
		_, _ = w.Pool.Exec(ctx, `DELETE FROM maple_brought_forward WHERE page = 'expenses'`)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM maple_expense_budgets`)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM maple_recurring_expenses`)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM maple_cost_centres`)
	})
	exec(`DELETE FROM maple_brought_forward WHERE page = 'expenses'`)
	exec(`INSERT INTO maple_brought_forward (page, measure, period, amount) VALUES
		('expenses', 'count', $1, 1000), ('expenses', 'spent', $1, 2000000000), ('expenses', 'paid', $1, 1500000000),
		('expenses', 'spent_same_day', $2, 1600000000),
		('expenses', 'payable', 'all', 300000000), ('expenses', 'overdue', 'all', 50000000),
		('expenses', 'due_week', 'all', 90000000), ('expenses', 'due_month', 'all', 160000000),
		('expenses', 'category:cloud-infra', $1, 700000000), ('expenses', 'category:other', $1, 300000000),
		('expenses', 'spent', $3, 250000000)`, year, lastYear, month)
	exec(`INSERT INTO maple_expense_budgets (period, amount_ugx) VALUES ($1, 3200000000), ($2, 345000000)
		ON CONFLICT (period) DO UPDATE SET amount_ugx = EXCLUDED.amount_ugx`, year, month)
	exec(`INSERT INTO maple_recurring_expenses (name, amount_ugx, badge, colour, position) VALUES
		('AWS Cloud Hosting', 86400000, 'aws', '#F59E0B', 1), ('Zoom (Meetings & Webinars)', 8400000, 'Z', '#2563EB', 2)`)
	exec(`INSERT INTO maple_recurring_expenses (name, amount_ugx, badge, colour, position, active) VALUES
		('Old CDN', 5000000, 'CD', '#64748B', 3, false)`)
	exec(`INSERT INTO maple_cost_centres (name, position) VALUES ('Finance', 1) ON CONFLICT (name) DO NOTHING`)
}

func TestTheExpensesPageAddsWhatItBroughtForwardToItsBills(t *testing.T) {
	w := world(t)
	admin := w.Person("admin", "", 0)
	cleanUp(t, w, admin)
	today := time.Now().In(time.FixedZone("EAT", 3*60*60))
	before := expensePage(t, w, admin)
	planned(t, w, today)
	after := expensePage(t, w, admin)

	y0, y1 := before["year"].(map[string]any), after["year"].(map[string]any)
	if num(y1, "count")-num(y0, "count") != 1000 || num(y1, "spent")-num(y0, "spent") != 2_000_000_000 || num(y1, "paid")-num(y0, "paid") != 1_500_000_000 {
		t.Errorf("the year does not add what it brought forward: %v then %v", y0, y1)
	}
	if num(y1, "budget") != 3_200_000_000 || num(y1, "spent_last_year") != 1_600_000_000 {
		t.Errorf("the year's budget and last year's spending by today: %v", y1)
	}
	p0, p1 := before["payable"].(map[string]any), after["payable"].(map[string]any)
	for key, want := range map[string]int64{"total": 300_000_000, "overdue": 50_000_000, "due_week": 90_000_000, "due_month": 160_000_000} {
		if num(p1, key)-num(p0, key) != want {
			t.Errorf("payable %s adds %d, want %d", key, num(p1, key)-num(p0, key), want)
		}
	}
	c0, _ := amountOf(before["by_category"].([]any), "Cloud & Infra")
	c1, _ := amountOf(after["by_category"].([]any), "Cloud & Infra")
	if c1-c0 != 700_000_000 {
		t.Errorf("Cloud & Infra adds %d", c1-c0)
	}
	if _, listed := amountOf(before["by_category"].([]any), "Other"); listed {
		t.Error("Other is listed before anything was brought forward to it")
	}
	if other, listed := amountOf(after["by_category"].([]any), "Other"); !listed || other != 300_000_000 {
		t.Errorf("Other: %d %v", other, listed)
	}
	months0, months1 := before["by_month"].([]any), after["by_month"].([]any)
	last0, last1 := months0[len(months0)-1].(map[string]any), months1[len(months1)-1].(map[string]any)
	if last1["label"] != today.Format("2006-01") || num(last1, "amount_ugx")-num(last0, "amount_ugx") != 250_000_000 || num(last1, "budget_ugx") != 345_000_000 {
		t.Errorf("this month's bar and budget: %v then %v", last0, last1)
	}
	if centres := after["cost_centres"].([]any); len(centres) == 0 || centres[0] != "Finance" {
		t.Errorf("cost centres: %v", centres)
	}
}

func TestRecurringExpensesAreTheActiveRecurringBillsAndTheMonthsSalaries(t *testing.T) {
	w := world(t)
	admin := w.Person("admin", "", 0)
	cleanUp(t, w, admin)
	today := time.Now().In(time.FixedZone("EAT", 3*60*60))
	planned(t, w, today)
	salaries := bill(381_280_000, true)
	salaries["category"], salaries["description"], salaries["vendor"] = "Salaries & Benefits", "Staff Salaries", "Maple HR"
	before := num(expensePage(t, w, admin)["recurring"].(map[string]any), "monthly_ugx")
	record(t, w, admin, salaries)
	recurring := expensePage(t, w, admin)["recurring"].(map[string]any)

	if got := num(recurring, "monthly_ugx") - before; got != 381_280_000 {
		t.Errorf("the month's salaries add %d to what recurs", got)
	}
	bills := recurring["bills"].([]any)
	if len(bills) != 2 {
		t.Fatalf("the active recurring bills: %v", bills)
	}
	aws := bills[0].(map[string]any)
	if aws["name"] != "AWS Cloud Hosting" || aws["badge"] != "aws" || aws["colour"] != "#F59E0B" || num(aws, "amount_ugx") != 86_400_000 {
		t.Errorf("the first recurring bill: %v", aws)
	}
}
