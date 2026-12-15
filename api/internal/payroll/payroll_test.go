package payroll

import (
	"testing"
)

// Edwin's FY 2026/27 resident monthly PAYE seed (the school payroll spec, section 2), as the database holds it.
var resident = Schedule{
	{Lower: 0, Base: 0, RateBP: 0},
	{Lower: 335_000, Base: 0, RateBP: 2000},
	{Lower: 410_000, Base: 15_000, RateBP: 2500},
	{Lower: 485_000, Base: 33_750, RateBP: 3000},
	{Lower: 10_000_000, Base: 2_888_250, RateBP: 4000},
}

var rates = Rates{EmployeeNSSFBP: 500, EmployerNSSFBP: 1000}

// The worked month (section 3): each tier's PAYE, NSSF and net pay.
func TestTheWorkedMonthPaysEachTierItsNet(t *testing.T) {
	for _, c := range []struct{ gross, paye, nssf, net, employer int64 }{
		{320_000, 0, 16_000, 304_000, 32_000},
		{850_000, 143_250, 42_500, 664_250, 85_000},
		{1_200_000, 248_250, 60_000, 891_750, 120_000},
		{1_500_000, 338_250, 75_000, 1_086_750, 150_000},
		{2_500_000, 638_250, 125_000, 1_736_750, 250_000},
	} {
		got, err := Compute(Input{Gross: c.gross}, resident, rates)
		if err != nil || got.PAYE != c.paye || got.EmployeeNSSF != c.nssf || got.Net != c.net || got.EmployerNSSF != c.employer {
			t.Errorf("gross %d: %+v %v", c.gross, got, err)
		}
	}
}

// Local Service Tax comes off before PAYE (section 2's worked case).
func TestLocalServiceTaxComesOffBeforePAYE(t *testing.T) {
	got, err := Compute(Input{Gross: 1_500_000, LST: 25_000}, resident, rates)
	if err != nil || got.Chargeable != 1_475_000 || got.PAYE != 330_750 || got.Net != 1_069_250 || got.EmployeeNSSF != 75_000 {
		t.Errorf("the LST month: %+v %v", got, err)
	}
}

// Above UGX 10m a further 10% applies to the excess, and other deductions can't take net pay below zero.
func TestTheTopBandAndNetPayNeverBelowZero(t *testing.T) {
	if got := resident.Tax(12_000_000); got != 2_888_250+800_000 {
		t.Errorf("12m: %d", got)
	}
	if _, err := Compute(Input{Gross: 400_000, Other: 500_000}, resident, rates); err == nil {
		t.Error("net pay below zero")
	}
	if _, err := Compute(Input{Gross: 400_000}, nil, rates); err == nil {
		t.Error("a payroll with no schedule for the employee's residency")
	}
}

// Local Service Tax by the monthly gross (Local Governments Act scale) in four instalments, July to October, or the
// whole year in the month the school chose.
func TestLocalServiceTaxInstalments(t *testing.T) {
	scale := LSTScale{{Lower: 0, Annual: 0}, {Lower: 100_001, Annual: 5_000}, {Lower: 1_000_001, Annual: 100_000}}
	for _, c := range []struct {
		gross       int64
		month, pick int
		want        int64
	}{
		{1_500_000, 7, 0, 25_000}, {1_500_000, 10, 0, 25_000}, {1_500_000, 11, 0, 0},
		{1_500_000, 3, 3, 100_000}, {1_500_000, 7, 3, 0}, {90_000, 7, 0, 0}, {150_000, 8, 0, 1_250},
	} {
		if got := scale.Instalment(c.gross, c.month, c.pick); got != c.want {
			t.Errorf("gross %d in month %d (chosen %d): %d, want %d", c.gross, c.month, c.pick, got, c.want)
		}
	}
}
