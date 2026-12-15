package main

import (
	"encoding/json"
	"testing"
)

func TestReceivablesFromExport(t *testing.T) {
	raw := json.RawMessage(`{
		"TODAY": "2026-10-31",
		"receivables": [
			{"id": "CON-2026-0143", "institution": "Hope Valley Schools", "plan": "Enterprise Plus", "contractValue": 420000000, "invoiced": 140000000, "paid": 44000000, "oldestDue": "2026-07-20"}
		],
		"commitments": [
			{"id": "C1", "receivable": "CON-2026-0143", "amount": 96000000, "due": "2026-11-10"}
		],
		"arTotals": {"total": 1856400000, "Current": 1124600000, "31 – 60 Days": 312000000, "61 – 90 Days": 210800000, "> 90 Days": 209000000, "contracts": 142},
		"arTrend": {"labels": ["Jan", "Feb"], "balance": [1.42, 1.38], "collections": [1.22, 1.22]},
		"arActivity": [{"text": "Payment received: UGX 40,000,000 – Unity Schools Network", "when": "Today, 10:24 AM"}]
	}`)
	got, err := receivablesFromExport(raw)
	if err != nil {
		t.Fatalf("receivablesFromExport: %v", err)
	}
	if len(got.receivables) != 1 || got.receivables[0].id != "CON-2026-0143" {
		t.Fatalf("unexpected receivables: %+v", got.receivables)
	}
	if len(got.commitments) != 1 || got.totals.contracts != 142 {
		t.Fatalf("unexpected commitments/totals: %+v", got)
	}
	if arBucketKey(140_000_000, 44_000_000, "2026-07-20", "2026-10-31") != "days_over_90" {
		t.Fatalf("expected > 90 days bucket")
	}
}
