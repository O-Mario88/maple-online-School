package main

import (
	"testing"
	"time"

	"github.com/O-Mario88/maple-online-School/api/internal/books"
)

const expensePlansSample = `{"platformFinance": {"corporate": {
	"TODAY": "2026-10-31",
	"costCentres": ["Technology", "People & Culture", "Finance"],
	"expStats": [{"label": "Total Expenses (YTD)", "value": "UGX 2,846,320,000", "delta": "12.8%", "icon": "layers", "tone": "blue"}],
	"expTotals": {"count": 1842, "spent": 2846320000, "paid": 2316400000, "budget": 3200000000,
	              "ap": {"total": 324600000, "overdue": 56400000, "dueWeek": 96000000, "dueMonth": 172200000}},
	"expByCategory": [{"label": "Cloud & Infrastructure", "value": 814200000, "color": "#2D4A6E"},
	                  {"label": "Software & AI Tools", "value": 353400000, "color": "#D97706"},
	                  {"label": "Other", "value": 312600000, "color": "#64748B"}],
	"expTrend": {"labels": ["Sep", "Oct"], "actual": [310, 330], "budget": [320, 345]},
	"recurring": [{"name": "AWS Cloud Hosting", "amount": 86400000, "badge": "aws", "color": "#D97706"},
	              {"name": "LiveKit (Live Classes)", "amount": 24600000, "badge": "LK", "color": "#101E45"}]
}}}`

func TestTheSampleExpensePlansComeFromTheDesign(t *testing.T) {
	// The sample's today (31 Oct) is two months before the seed's (8 Dec): its months move two months on.
	now := time.Date(2026, 12, 8, 9, 0, 0, 0, time.UTC)
	p, err := expensePlansFromExport(commandPagesWith(expensePlansSample), now)
	if err != nil {
		t.Fatal(err)
	}
	if p.Budgets["2026"] != 3_200_000_000 || p.Budgets["2026-11"] != 320_000_000 || p.Budgets["2026-12"] != 345_000_000 || len(p.Budgets) != 3 {
		t.Errorf("the year's and the months' budgets: %v", p.Budgets)
	}
	if len(p.Recurring) != 2 || p.Recurring[0] != (recurringSample{Name: "AWS Cloud Hosting", Amount: 86_400_000, Badge: "aws", Colour: "#D97706"}) {
		t.Errorf("the recurring bills: %+v", p.Recurring)
	}
	if len(p.Centres) != 3 || p.Centres[2] != "Finance" {
		t.Errorf("the cost centres: %v", p.Centres)
	}
	year := p.Figures["2026"]
	if year["count"] != 1842 || year["spent"] != 2_846_320_000 || year["paid"] != 2_316_400_000 {
		t.Errorf("the year's figures: %v", year)
	}
	if year[books.CategoryKey("Cloud & Infra")] != 814_200_000 || year[books.CategoryKey("Software & AI")] != 353_400_000 || year["category:other"] != 312_600_000 {
		t.Errorf("spending by category, in the API's categories: %v", year)
	}
	// Up 12.8% on last year: last year had spent the year's spending over 1.128 by the same day.
	if got := p.Figures["2025"]["spent_same_day"]; got != 2_523_333_333 {
		t.Errorf("last year's spending by today: %d", got)
	}
	all := p.Figures["all"]
	if all["payable"] != 324_600_000 || all["overdue"] != 56_400_000 || all["due_week"] != 96_000_000 || all["due_month"] != 172_200_000 {
		t.Errorf("what is owed: %v", all)
	}
	if p.Figures["2026-12"]["spent"] != 330_000_000 || p.Figures["2026-11"]["spent"] != 310_000_000 {
		t.Errorf("the month bars: %v %v", p.Figures["2026-11"], p.Figures["2026-12"])
	}
}

func TestTheBillsFiguresAreKeyedLikeTheSample(t *testing.T) {
	rec := books.Expenses{
		Year:       books.Year{Count: 8, Spent: 616_280_000, Paid: 507_680_000},
		Payable:    books.Payable{Total: 108_600_000, Overdue: 36_000_000, DueWeek: 24_600_000, DueMonth: 48_000_000},
		ByCategory: []books.Amount{{Label: "Cloud & Infra", AmountUGX: 111_000_000}},
		ByMonth:    []books.MonthSpend{{Label: "2026-12", AmountUGX: 516_280_000}},
	}
	got := expenseRecordFigures(rec, "2026")
	if got["2026"]["count"] != 8 || got["2026"]["spent"] != 616_280_000 || got["2026"]["category:cloud-infra"] != 111_000_000 {
		t.Errorf("the year: %v", got["2026"])
	}
	if got["all"]["payable"] != 108_600_000 || got["all"]["overdue"] != 36_000_000 || got["2026-12"]["spent"] != 516_280_000 {
		t.Errorf("what is owed and the months: %v %v", got["all"], got["2026-12"])
	}
}

func TestTheSampleExpensePlansMustBeWhole(t *testing.T) {
	now := time.Now()
	for _, raw := range []string{
		`{}`,
		`{"platformFinance": {"corporate": {"TODAY": "2026-10-31", "expByCategory": [{"label": "Travel", "value": 1}]}}}`,
		`{"platformFinance": {"corporate": {"TODAY": "2026-10-31", "expTrend": {"labels": ["Smarch"], "actual": [1], "budget": [1]}}}}`,
		`{"platformFinance": {"corporate": {"TODAY": "2026-10-31", "recurring": [{"name": "X", "amount": 1, "badge": "X", "color": "blue"}]}}}`,
	} {
		if _, err := expensePlansFromExport(commandPagesWith(raw), now); err == nil {
			t.Errorf("accepted %s", raw)
		}
	}
}

func TestAMonthsBarIsTheSamplesEvenWhenItsBillsCountMore(t *testing.T) {
	// The sample's October bar (330M) is less than its October bills (616M): the month carries the difference, so the
	// page draws the sample's bar; a year or the payables never go below nothing.
	month := expenseForward("2026-12", map[string]int64{"spent": 330_000_000}, map[string]int64{"spent": 516_280_000})
	if month["spent"] != -186_280_000 {
		t.Fatalf("December brings forward %d, want -186280000", month["spent"])
	}
	year := expenseForward("2026", map[string]int64{"spent": 100}, map[string]int64{"spent": 150})
	if year["spent"] != 0 {
		t.Fatalf("the year brings forward %d, want 0", year["spent"])
	}
}
