package main

import (
	"encoding/json"
	"testing"
	"time"
)

const ledgerSample = `{"ledger": {
  "student": {"name": "Daniel Okello"},
  "breakdown": [
    {"item": "Tuition Fee", "amount": 450000, "status": "Paid"},
    {"item": "Boarding Fee", "amount": 0, "status": "N/A"},
    {"item": "Activity Fee", "amount": 50000, "status": "Unpaid"}
  ],
  "transactions": [
    {"date": "Aug 1, 2026", "desc": "Opening Balance", "type": "Balance", "method": "-", "ref": "-", "debit": 0, "credit": 0, "by": "System"},
    {"date": "Sep 1, 2026", "desc": "Invoice INV-001 (Term 1)", "type": "Invoice", "method": "-", "ref": "INV-001", "debit": 500000, "credit": 0, "by": "System"},
    {"date": "Sep 5, 2026", "desc": "Partial Scholarship", "type": "Adjustment", "method": "-", "ref": "ADJ-001", "debit": 0, "credit": 100000, "by": "Bursar"},
    {"date": "Oct 5, 2026", "desc": "Bank Transfer Payment", "type": "Payment", "method": "Bank Transfer", "ref": "UTB789012", "debit": 0, "credit": 300000, "by": "System"},
    {"date": "Oct 15, 2026", "desc": "ICT Fee Payment", "type": "Payment", "method": "Card (VISA)", "ref": "VISA998877", "debit": 0, "credit": 100000, "by": "System"},
    {"date": "Oct 20, 2026", "desc": "Examination Fee Payment", "type": "Payment", "method": "Airtel Money", "ref": "AIRTEL34567", "debit": 0, "credit": 120000, "by": "Bursar"}
  ]}}`

func TestTheLedgerSampleIsBilledAdjustedAndPaidFromTheTermsFirstDay(t *testing.T) {
	pages := pagesExport{Pages: map[string]json.RawMessage{"schoolAdmin": json.RawMessage(ledgerSample)}}
	opened := time.Date(2026, 10, 11, 8, 0, 0, 0, seedZone)
	plan, err := loadLedgerPlan(pages, opened)
	if err != nil {
		t.Fatal(err)
	}
	if plan.student != "Daniel Okello" {
		t.Errorf("student %q", plan.student)
	}
	if len(plan.fees) != 2 || plan.fees[0].name != "Tuition Fee" || plan.fees[1].name != "Activity Fee" || plan.fees[1].amount != 50000 {
		t.Errorf("the boarding fee he doesn't pay isn't billed: %+v", plan.fees)
	}
	if len(plan.adjustments) != 1 || plan.adjustments[0].amount != 100000 || plan.adjustments[0].reason != "Partial Scholarship" || !plan.adjustments[0].bursar {
		t.Errorf("adjustments %+v", plan.adjustments)
	}
	if !plan.adjustments[0].at.Equal(time.Date(2026, 10, 15, 10, 0, 0, 0, seedZone)) {
		t.Errorf("the adjustment falls four days after the bill: %v", plan.adjustments[0].at)
	}
	want := []ledgerPayment{
		{ref: "UTB789012", method: "bank", amount: 300000, at: time.Date(2026, 11, 14, 10, 0, 0, 0, seedZone)},
		{ref: "VISA998877", method: "card", amount: 100000, at: time.Date(2026, 11, 24, 10, 0, 0, 0, seedZone)},
		{ref: "AIRTEL34567", method: "airtel_money", amount: 120000, at: time.Date(2026, 11, 29, 10, 0, 0, 0, seedZone), bursar: true},
	}
	if len(plan.payments) != len(want) {
		t.Fatalf("payments %+v", plan.payments)
	}
	for i, p := range plan.payments {
		if p.ref != want[i].ref || p.method != want[i].method || p.amount != want[i].amount || !p.at.Equal(want[i].at) || p.bursar != want[i].bursar {
			t.Errorf("payment %d: %+v, want %+v", i, p, want[i])
		}
	}
}

func TestTheLedgerMethodsAreTheAPIs(t *testing.T) {
	for label, want := range map[string]string{"Bank Transfer": "bank", "MTN Mobile Money": "mtn_momo", "Airtel Money": "airtel_money", "Card (VISA)": "card", "Cash": "cash"} {
		if got := ledgerMethod(label); got != want {
			t.Errorf("%s: %s, want %s", label, got, want)
		}
	}
}
