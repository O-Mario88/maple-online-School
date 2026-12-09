package main

import (
	"testing"
	"time"
)

const payrollPlansSample = `{"platformFinance": {"corporate": {
	"staff": [{"id": "MPL-0012", "name": "Naome Auma", "department": "Finance", "employment": "Permanent", "gross": 12500000,
	           "photo": {"path": "assets/faces/aisha.jpg"}, "history": []}],
	"previousGross": {"MPL-0012": 12500000},
	"payTotals": {"employees": 251, "gross": 328000000, "paye": 61400000, "nssfEmployee": 14800000, "wht": 1920000,
	              "deductions": 78120000, "net": 249880000, "nssfEmployer": 29600000, "benefits": 23680000, "cost": 381280000},
	"payStats": [{"label": "Payroll Cost (Oct)", "value": "UGX 381,280,000", "delta": "5.8%", "icon": "database", "tone": "purple"}],
	"payTrend": {"labels": ["Sep", "Oct"], "net": [245, 250], "total": [374, 381]},
	"runs": [
		{"period": "Oct 2026", "label": "Oct 2026 Payroll", "amount": 381280000, "preparedBy": "Grace Nankya", "approvals": ["Denis Okello", "Samuel Mugisha (CFO)"], "status": "Approved"},
		{"period": "Nov 2026", "label": "Nov 2026 Payroll (Draft)", "amount": 384900000, "preparedBy": "Grace Nankya", "approvals": [], "status": "Draft"},
		{"period": "Dec 2026 Bonus", "label": "Year-End Bonus (Dec)", "amount": 84000000, "preparedBy": "Grace Nankya", "approvals": [], "status": "Draft"}
	],
	"calendar": [
		{"label": "Nov 2026 Payroll", "run": "Nov 26, 2026", "inDays": 26, "color": "#15803D"},
		{"label": "Dec 2026 Payroll", "run": "Dec 24, 2026", "inDays": 54, "color": "#2D4A6E"},
		{"label": "Year-End Bonus", "run": "Dec 24, 2026", "inDays": 54, "color": "#2D4A6E"}
	]
}}}`

// The seed's month is December: the sample's draft (November) moves one month on.
var payrollSeedNow = time.Date(2026, 12, 9, 9, 0, 0, 0, time.UTC)

func TestTheSamplePayrollPlansComeFromTheDesign(t *testing.T) {
	p, err := payrollPlansFromExport(commandPagesWith(payrollPlansSample), payrollSeedNow)
	if err != nil {
		t.Fatal(err)
	}
	if p.Closed != "2026-11" || p.Draft != "2026-12" {
		t.Errorf("the closed and draft months: %s %s", p.Closed, p.Draft)
	}
	if p.Bonus != (bonusSample{Period: "2026-12-01", Amount: 84_000_000, PreparedBy: "Grace Nankya"}) {
		t.Errorf("the year-end bonus stays in December of the draft's year: %+v", p.Bonus)
	}
	want := []calendarSample{{"Dec 2026 Payroll", "2026-12-26"}, {"Jan 2027 Payroll", "2027-01-24"}, {"Year-End Bonus", "2026-12-24"}}
	if len(p.Calendar) != len(want) {
		t.Fatalf("the calendar: %+v", p.Calendar)
	}
	for i, c := range want {
		if p.Calendar[i] != c {
			t.Errorf("calendar %d: %+v, want %+v", i, p.Calendar[i], c)
		}
	}
	if p.Totals["staff"] != 251 || p.Totals["cost"] != 381_280_000 || p.Totals["nssf_employee"] != 14_800_000 {
		t.Errorf("the company's totals: %v", p.Totals)
	}
	if p.Months["2026-10"] != (monthSample{Net: 245_000_000, Cost: 374_000_000}) || len(p.Months) != 2 {
		t.Errorf("the trend's months, moved one on: %v", p.Months)
	}
	if p.DraftCost != 384_900_000 || p.LastYearCost != 360_378_072 {
		t.Errorf("the draft's cost and the closed month's a year before: %d %d", p.DraftCost, p.LastYearCost)
	}
}

func TestThePayrollBringsForwardWhatItsStaffDontCount(t *testing.T) {
	p, err := payrollPlansFromExport(commandPagesWith(payrollPlansSample), payrollSeedNow)
	if err != nil {
		t.Fatal(err)
	}
	staff := map[string]int64{"staff": 1, "cost": 14_000_000, "net": 9_000_000}
	closed := map[string]int64{"staff": 1, "cost": 13_900_000, "net": 8_900_000}
	f := payrollForward(p, staff, closed)
	if f["all"]["staff"] != 250 || f["all"]["cost"] != 381_280_000-14_000_000 || f["all"]["net"] != 249_880_000-9_000_000 {
		t.Errorf("today's totals bring forward the rest of the company: %v", f["all"])
	}
	if f["2026-11"]["cost"] != 381_280_000-13_900_000 || f["2026-11"]["staff"] != 250 {
		t.Errorf("the closed run brings forward the rest of its month: %v", f["2026-11"])
	}
	if f["2026-12"]["cost"] != 384_900_000-381_280_000 || len(f["2026-12"]) != 1 {
		t.Errorf("the draft brings forward what it adds to today's cost: %v", f["2026-12"])
	}
	if f["2026-10"]["cost"] != 374_000_000 || f["2026-10"]["net"] != 245_000_000 {
		t.Errorf("a month with no run is the sample's: %v", f["2026-10"])
	}
	if f["2025-11"]["cost"] != 360_378_072 {
		t.Errorf("the closed month a year before: %v", f["2025-11"])
	}
}
