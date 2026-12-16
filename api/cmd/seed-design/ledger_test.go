package main

import (
	"encoding/json"
	"testing"
)

func TestLedgerFromExport(t *testing.T) {
	raw := json.RawMessage(`{
		"accounts": [
			{"code": "1100", "name": "Bank – Stanbic (UGX)", "type": "Asset", "sub": "Cash & Bank", "status": "Active"},
			{"code": "4000", "name": "Subscription Revenue", "type": "Income", "sub": "Revenue", "status": "Active"}
		],
		"entries": [
			{
				"id": "JRN-010248",
				"date": "2026-10-29",
				"description": "Record platform subscription revenue (Oct)",
				"source": "Subscriptions",
				"status": "Posted",
				"createdBy": "System",
				"postedBy": "System",
				"lines": [
					{"account": "1100", "debit": 480000000, "credit": 0},
					{"account": "4000", "debit": 0, "credit": 480000000}
				]
			}
		],
		"journalCount": 1248,
		"periods": [
			{"name": "Oct 2026", "start": "2026-10-01", "end": "2026-10-31", "status": "Open"}
		],
		"bank": {"statement": 5920400000},
		"bankItems": [
			{"id": "BI-1", "description": "Interest credited", "amount": 2400000, "booked": false}
		],
		"incomeTrend": {"labels": ["Jan", "Feb"], "revenue": [820, 850], "expenses": [560, 590]}
	}`)
	got, err := ledgerFromExport(raw)
	if err != nil {
		t.Fatalf("ledgerFromExport: %v", err)
	}
	if len(got.accounts) != 2 || len(got.entries) != 1 || got.journalCount != 1248 {
		t.Fatalf("unexpected ledger seed: %+v", got)
	}
	if got.bankStmtUGX != 5_920_400_000 || len(got.bankItems) != 1 {
		t.Fatalf("unexpected bank seed: %+v", got)
	}
}
