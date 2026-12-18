package main

import (
	"encoding/json"
	"testing"
)

func TestRecognitionFromExport(t *testing.T) {
	raw := json.RawMessage(`{
		"TODAY": "2026-10-31",
		"recItems": [
			{"id": "SUB-2026-0143", "customer": "Hope Valley Schools", "ref": "SCH-00184", "type": "Subscription", "total": 420000000, "cash": 420000000, "method": "straight", "start": "2026-05-01", "periods": 12},
			{"id": "CAN-2026-0066", "customer": "Lakeside Learning Trust", "ref": "SCH-00641", "type": "Cancellation", "total": 100000000, "cash": 100000000, "method": "straight", "start": "2026-07-01", "periods": 10, "cancelled": "2026-10-31"}
		],
		"recTotals": {"cash": 5918700000, "earned": 4386750000, "deferred": 1475650000, "month": 482600000, "adjustments": 56300000, "records": 2864},
		"position": {"opening": 1320400000, "prepayments": 2186000000, "recognized": 1982750000, "cancellations": 48000000},
		"recTrend": {"labels": ["Jan", "Feb"], "cash": [300, 250], "earned": [240, 220], "deferred": [60, 70]},
		"upcoming": [{"date": "Nov 1, 2026", "amount": 482600000}]
	}`)
	got, err := recognitionFromExport(raw)
	if err != nil {
		t.Fatalf("recognitionFromExport: %v", err)
	}
	if len(got.items) != 2 || got.totals.records != 2864 || got.upcoming[0].period != "2026-11" {
		t.Fatalf("unexpected recognition seed: %+v", got)
	}
	// 6 months (May..Oct) of 12 on 420M = 210M earned, 210M deferred
	e, d, r := recItemEval(got.items[0], got.today)
	if e != 210_000_000 || d != 210_000_000 || r != 0 {
		t.Fatalf("unexpected straight-line eval: earned=%d deferred=%d reversed=%d", e, d, r)
	}
	// 4 months (Jul..Oct) of 10 on 100M cancelled = 40M earned, 0 deferred, 60M reversed
	e2, d2, r2 := recItemEval(got.items[1], got.today)
	if e2 != 40_000_000 || d2 != 0 || r2 != 60_000_000 {
		t.Fatalf("unexpected cancellation eval: earned=%d deferred=%d reversed=%d", e2, d2, r2)
	}
}

func TestRecognitionLastYearReproducesTheDesignsChanges(t *testing.T) {
	got := recognitionLastYear(recTotalsSeed{cash: 5_918_700_000, earned: 3_705_503_125})
	if got["cash"] != 5_155_662_021 || got["earned"] != 3_305_533_564 {
		t.Fatalf("last year = %v, want cash 5155662021 and earned 3305533564", got)
	}
}
