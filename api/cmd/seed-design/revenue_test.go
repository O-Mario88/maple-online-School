package main

import "testing"

// The Revenue page's sample: the ten October batches it shows, each split so escrow and Maple's share make what
// reached Maple after fees, one still waiting for its deposit; and the months before October its charts draw.
func TestTheSeededRevenueIsTheMockupsOctober(t *testing.T) {
	batches := sampleRevenueBatches()
	if len(batches) != 10 {
		t.Fatalf("%d batches", len(batches))
	}
	waiting := 0
	for _, b := range batches {
		if b.Escrow <= 0 || b.Escrow >= b.expected() {
			t.Errorf("%s holds %d of %d for teachers", b.ref(), b.Escrow, b.expected())
		}
		if b.Day.Month() != 10 || b.Day.Year() != 2026 {
			t.Errorf("%s is on %s", b.ref(), b.Day)
		}
		if b.Deposit == nil {
			waiting++
			continue
		}
		if *b.Deposit != b.expected() {
			t.Errorf("%s was deposited %d of %d", b.ref(), *b.Deposit, b.expected())
		}
	}
	if waiting != 1 || batches[6].Deposit != nil || batches[6].ref() != "PAY-20261025-001" {
		t.Errorf("only PAY-20261025-001 is still settling")
	}
	if first := batches[0]; first.ref() != "ST-20261031-001" || first.Provider != "Stripe" || first.Escrow != 346_220_000 {
		t.Errorf("the newest batch: %+v", first)
	}
	f := revenueForward()
	if got := f[forwardKey{"escrow", "2026-09"}]; got != 1_050_000_000 {
		t.Errorf("September's escrow: %d", got)
	}
	if got := f[forwardKey{"byos_gross", "2026-10"}]; got != 250_000_000 {
		t.Errorf("October's BYOS money: %d", got)
	}
	if got := f[forwardKey{"byos_transactions", "2026-10"}]; got != 616 {
		t.Errorf("October's BYOS transactions: %d", got)
	}
	if _, ok := f[forwardKey{"gross", "2026-10"}]; ok {
		t.Error("October's gross comes from its batches, not brought forward")
	}
}
