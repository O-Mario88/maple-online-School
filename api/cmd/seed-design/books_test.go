package main

import (
	"encoding/json"
	"testing"
	"time"
)

func commandPagesWith(center string) pagesExport {
	return pagesExport{Pages: map[string]json.RawMessage{"commandCenter": json.RawMessage(center)}}
}

const expensesSample = `{"platformFinance": {"corporate": {
	"TODAY": "2026-10-31",
	"expenses": [
		{"id": "EXP-2026-1842", "date": "2026-10-29", "description": "Cloud Hosting – Oct 2026", "category": "Cloud & Infra",
		 "vendor": "Amazon Web Services", "costCentre": "Technology", "amount": 86400000, "due": "2026-11-05", "receipt": true, "status": "Paid",
		 "history": [{"by": "Grace Nankya", "action": "Recorded", "at": "2026-10-29"}, {"by": "Denis Okello", "action": "Approved (1 of 2)", "at": "2026-10-29"},
		             {"by": "Samuel Mugisha", "action": "Approved (2 of 2)", "at": "2026-10-29"}, {"by": "Denis Okello", "action": "Paid", "at": "2026-10-30"}]},
		{"id": "EXP-2026-1814", "date": "2026-10-15", "description": "Office & Admin Expenses", "category": "Admin & Operations",
		 "vendor": "City Supplies Ltd.", "costCentre": "Operations", "amount": 6400000, "due": "2026-11-14", "receipt": false, "status": "Rejected",
		 "history": [{"by": "Grace Nankya", "action": "Recorded", "at": "2026-10-15"}, {"by": "Denis Okello", "action": "Rejected: Duplicate invoice", "at": "2026-10-16"}]}
	],
	"expTotals": {"count": 1842, "spent": 2846320000}
}}}`

func TestTheSampleExpensesBecomeMaplesBills(t *testing.T) {
	now := time.Date(2026, 12, 8, 9, 0, 0, 0, time.UTC)
	bills, err := expensesFromExport(commandPagesWith(expensesSample), now)
	if err != nil {
		t.Fatal(err)
	}
	if len(bills) != 2 {
		t.Fatalf("both sample bills: %+v", bills)
	}
	b := bills[0]
	// The sample's today (31 Oct) becomes the seed's today (8 Dec): 38 days later.
	if b.Ref != "EXP-2026-1842" || b.RecordedOn != "2026-12-06" || b.DueOn != "2026-12-13" || b.Status != "paid" || b.AmountUGX != 86_400_000 ||
		b.Category != "Cloud & Infra" || b.CostCentre != "Technology" || !b.Receipt {
		t.Errorf("a bill's details, its dates moved: %+v", b)
	}
	actions := ""
	for _, s := range b.Steps {
		actions += s.Action + " "
	}
	if actions != "recorded approved approved paid " || b.Steps[1].By != "Denis Okello" || b.Steps[3].At != "2026-12-07" {
		t.Errorf("the approval trail, in the API's words: %+v", b.Steps)
	}
	r := bills[1]
	if r.Status != "rejected" || r.Receipt || r.Steps[1].Action != "rejected" || r.Steps[1].Note != "Duplicate invoice" {
		t.Errorf("a rejected bill keeps its reason: %+v", r)
	}
}

func TestTheSampleExpensesMustBeWhole(t *testing.T) {
	now := time.Now()
	for _, raw := range []string{
		`{}`,
		`{"platformFinance": {"corporate": {"TODAY": "2026-10-31", "expenses": []}}}`,
		`{"platformFinance": {"corporate": {"TODAY": "2026-10-31", "expenses": [{"id": "EXP-2026-1", "date": "x", "amount": 1, "status": "Paid", "history": []}]}}}`,
		`{"platformFinance": {"corporate": {"TODAY": "2026-10-31", "expenses": [{"id": "EXP-2026-1842", "date": "2026-10-29", "due": "2026-11-05", "amount": 1, "status": "Lost", "history": []}]}}}`,
	} {
		if _, err := expensesFromExport(commandPagesWith(raw), now); err == nil {
			t.Errorf("%s: want an error", raw)
		}
	}
}
