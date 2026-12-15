package main

import (
	"encoding/json"
	"testing"
	"time"
)

const feesSample = `{"fees": {
	"stats": [
		{"value": "UGX 185,600,000", "progress": 0.78},
		{"value": "UGX 41,200,000", "progress": 0.17},
		{"value": "213", "progress": 0.17},
		{"value": "1,248", "progress": 1}
	],
	"trend": {"labels": ["Jan", "Feb", "Mar", "Apr", "May", "Jun"], "collected": [18, 26, 30, 34, 38, 44], "outstanding": [10, 9, 10, 11, 9, 12]},
	"status": {"full": 975, "partial": 60, "arrears": 213}
}}`

func TestTheFeesSampleGivesTheTermsFigures(t *testing.T) {
	var x feesExport
	if err := json.Unmarshal([]byte(feesSample), &x); err != nil {
		t.Fatal(err)
	}
	months := []string{"jul", "aug", "sep", "oct", "nov", "dec"}
	want, err := feesTargets(x, months)
	if err != nil {
		t.Fatal(err)
	}
	for measure, n := range map[string]int64{
		"collected": 185_600_000, "outstanding": 41_200_000, "students": 1248,
		"status:full": 975, "status:partial": 60, "status:arrears": 213,
		// 185.6 million is 78% of the target the design shows it against.
		"billed":              237_948_718,
		"trend:collected:jul": 18_000_000, "trend:outstanding:dec": 12_000_000,
	} {
		if want[measure] != n {
			t.Errorf("%s: want %d, got %d", measure, n, want[measure])
		}
	}
	if _, err := feesTargets(x, months[:5]); err == nil {
		t.Error("a chart of five months can't hold the design's six")
	}
}

func TestTheCollectionTrendEndsWithTheTermOrToday(t *testing.T) {
	end := time.Date(2027, 1, 8, 0, 0, 0, 0, time.UTC)
	got := trendMonths(end, time.Date(2026, 12, 9, 0, 0, 0, 0, time.UTC))
	if len(got) != 6 || got[0].key != "2026-07" || got[0].name != "jul" || got[5].key != "2026-12" {
		t.Fatalf("a term still running ends with this month: %v", got)
	}
	got = trendMonths(time.Date(2026, 5, 1, 0, 0, 0, 0, time.UTC), time.Date(2026, 12, 9, 0, 0, 0, 0, time.UTC))
	if got[0].key != "2025-12" || got[5].key != "2026-05" {
		t.Fatalf("a finished term ends with its last month: %v", got)
	}
}

func TestAnInvoiceIsLateOnceAShareFallsDueUnpaid(t *testing.T) {
	plan := []installmentStep{{due: "2026-10-25", percent: 40}, {due: "2026-11-11", percent: 30}, {due: "2027-01-05", percent: 30}}
	today := "2026-12-09"
	for name, c := range map[string]struct {
		total, settled int64
		late           bool
	}{
		"paid the first two shares": {1000, 700, false},
		"paid the first share only": {1000, 400, true},
		"paid nothing":              {1000, 0, true},
	} {
		if got := lateUnderPlan(c.total, c.settled, plan, today); got != c.late {
			t.Errorf("%s: want late %v, got %v", name, c.late, got)
		}
	}
	if lateUnderPlan(1000, 0, nil, today) {
		t.Error("with no plan, nothing is late here (the invoice's own due date decides)")
	}
}
