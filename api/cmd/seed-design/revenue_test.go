package main

import (
	"encoding/json"
	"testing"
)

func TestRevenueFromExport(t *testing.T) {
	raw := json.RawMessage(`{
		"batches": [
			{"n": 1, "id": "ST-20261031-001", "provider": "Stripe", "date": "Oct 31, 2026", "txns": 2348, "gross": 485200000, "fees": 14556000, "escrow": 346220000, "maple": 124424000, "status": "Settled"},
			{"n": 7, "id": "PAY-20261025-001", "provider": "Paystack", "date": "Oct 25, 2026", "txns": 1342, "gross": 278450000, "fees": 8353500, "escrow": 200484000, "maple": 69612500, "status": "Settling"}
		],
		"october": {"gross": 2482150000, "fees": 74463000, "escrow": 1794980000, "commissionRate": 24.7, "marketplaceTxns": 24216, "byosTxns": 616},
		"breakdown": {"months": ["May", "Jun"], "escrow": [0.52, 0.6], "maple": [0.2, 0.22], "fees": [0.09, 0.1], "byos": [0.06, 0.06]},
		"marketVsByos": {"months": ["May", "Jun"], "market": [0.85, 0.82], "byos": [0.06, 0.06], "commission": [41, 46]},
		"methods": [
			{"label": "Mobile Money (MoMo)", "pct": 42, "color": "#2563EB"},
			{"label": "Card Payments (Stripe)", "pct": 28, "color": "#15803D"}
		]
	}`)

	seed, err := revenueFromExport(raw)
	if err != nil {
		t.Fatalf("revenueFromExport failed: %v", err)
	}
	if len(seed.batches) != 2 || seed.batches[1].Status != "Settling" {
		t.Fatalf("unexpected batches: %+v", seed.batches)
	}
	if seed.october.Gross != 2482150000 || seed.commissionTenthPct() != 247 {
		t.Fatalf("unexpected october: %+v", seed.october)
	}
	if len(seed.breakdown.Months) != 2 || len(seed.methods) != 2 {
		t.Fatalf("unexpected breakdown/methods: %+v / %+v", seed.breakdown, seed.methods)
	}
}
