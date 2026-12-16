package main

import (
	"testing"
	"time"
)

func TestTheTrendsEarlierMonthsKeepTheDesignsShapeAndAddUpToLastTerm(t *testing.T) {
	design := []float64{120, 210, 170, 230, 200, 240, 250, 190, 230, 210}
	months := monthsBroughtForward(design, 9, 5, 8, 12_620_000)
	var lastTerm int64
	for m := 5; m <= 8; m++ {
		lastTerm += months[m]
	}
	if lastTerm != 12_620_000 {
		t.Errorf("May to August add up to last term's figure: %d", lastTerm)
	}
	if len(months) != 9 || months[10] != 0 {
		t.Errorf("only January to September are brought forward: %v", months)
	}
	if months[7] <= months[8] || months[1] >= months[2] {
		t.Errorf("the months keep the design's shape: %v", months)
	}
}

func TestTheBudgetIsSetSoTheTermHasUsedTheDesignsShare(t *testing.T) {
	lines := budgetFor(map[string]int64{"5100": 12_000_000, "5205": 1_800_000, "5301": 0}, 0.92)
	var total int64
	for _, n := range lines {
		total += n
	}
	if used := float64(13_800_000) / float64(total); used < 0.9195 || used > 0.9205 {
		t.Errorf("92%% used: %.4f of %d", used, total)
	}
	if _, ok := lines["5301"]; ok {
		t.Errorf("an account that spent nothing isn't budgeted: %v", lines)
	}
}

func TestTheSamplesBillsMoveToTheSeedsDays(t *testing.T) {
	sh := shift{days: 61, zone: time.UTC}
	b, err := sampleBill(sampleOverviewBill{ID: "B-0011", Vendor: "Safe Water Ltd", Amount: 1_200_000, Due: "Oct 20, 2026", Status: "Approved"}, sh)
	if err != nil {
		t.Fatal(err)
	}
	if b.number != 11 || b.account != "5201" || b.status != "approved" || b.due.Format("2006-01-02") != "2026-12-20" || b.date.Format("2006-01-02") != "2026-12-06" {
		t.Errorf("the bill: %+v", b)
	}
	if _, err := sampleBill(sampleOverviewBill{ID: "B-0001", Vendor: "Unknown Vendor", Due: "Oct 20, 2026", Status: "Pending"}, sh); err == nil {
		t.Error("a vendor with no expense account is refused")
	}
}

// The design's tiles give this term's income and expenses; what the ledger doesn't hold of them is brought forward.
func TestThisTermsTilesAreBroughtForwardBeyondTheLedger(t *testing.T) {
	stats := []sampleStat{{Label: "Total Income", Value: "UGX 185,600,000"}, {Label: "Total Expenses", Value: "UGX 123,400,000"}}
	income, expenses, err := termTiles(stats)
	if err != nil || income != 185_600_000 || expenses != 123_400_000 {
		t.Fatalf("the tiles: %d %d %v", income, expenses, err)
	}
	if got := beyondLedger(income, 14_760_000); got != 170_840_000 {
		t.Errorf("brought forward beyond the ledger: %d", got)
	}
	if got := beyondLedger(1_000, 5_000); got != 0 {
		t.Errorf("a ledger already past the tile brings nothing forward: %d", got)
	}
	if _, _, err := termTiles([]sampleStat{{Label: "Total Income", Value: "lots"}}); err == nil {
		t.Error("a tile that isn't an amount is refused")
	}
}

// This term's brought-forward income falls in the term's months so far, in equal shares that add up to it.
func TestThisTermsBroughtForwardIsSpreadOverItsMonthsSoFar(t *testing.T) {
	got := spreadOver(100, []int{10, 11, 12})
	if got[10]+got[11]+got[12] != 100 || got[10] != 33 || got[12] != 34 {
		t.Errorf("spread: %v", got)
	}
}
