package main

import "testing"

// The Tax page's sample: October's VAT sales its table shows (St. Mark's DST and Sunrise's withholding aren't
// Maple sales, so they aren't posted), priced so their VAT is the design's 18% of the taxable amount, Hope
// International's still waiting for eFRIS; and the months before, brought forward so the cards add up.
func TestTheSeededTaxIsTheMockupsOctober(t *testing.T) {
	sales := sampleTaxSales()
	if len(sales) != 8 {
		t.Fatalf("%d sales", len(sales))
	}
	waiting := 0
	for _, s := range sales {
		if got := vatIn(s.Gross); got*100 != s.Taxable*18 {
			t.Errorf("%s: VAT %d on taxable %d", s.Reference, got, s.Taxable)
		}
		if s.Date.Year() != 2026 || s.Date.Month() != 10 {
			t.Errorf("%s is on %s", s.Reference, s.Date)
		}
		if s.Receipt == "" {
			waiting++
		}
	}
	if waiting != 1 || sales[5].Customer != "Hope International" || sales[5].Receipt != "" {
		t.Errorf("only Hope International waits for eFRIS")
	}
	if first := sales[0]; first.Reference != "TXN-20261026-001" || first.Gross != 14_750_000 || first.Receipt != "EFRIS-20261026-7781" {
		t.Errorf("the newest sale: %+v", first)
	}

	const ledgerVAT, ledgerWHT = 7_583_400, 1_000_000
	f := taxForward(ledgerVAT, ledgerWHT)
	if f[forwardKey{"vat", "2026-10"}]+ledgerVAT != 368_400_000 || f[forwardKey{"wht", "2026-10"}]+ledgerWHT != 28_400_000 {
		t.Errorf("October's VAT and WHT come to the cards' UGX 368.4M and 28.4M")
	}
	sep := f[forwardKey{"vat", "2026-09"}] + f[forwardKey{"wht", "2026-09"}] + f[forwardKey{"dst", "2026-09"}] + f[forwardKey{"other", "2026-09"}]
	if sep != 322_300_000 {
		t.Errorf("September's tax makes October's 28%% rise: %d", sep)
	}
	if f[forwardKey{"vat", "2026-05"}] != 96_000_000 || f[forwardKey{"other", "2026-08"}] != 44_000_000 {
		t.Errorf("May to August are the chart's")
	}
}
