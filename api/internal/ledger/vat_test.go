package ledger

import "testing"

// Maple registered for VAT (Edwin, 14 Dec 2026): its prices stay as they are and hold 18/118 of output VAT, which
// waits in 2330 for the monthly return. Only Maple's own supply carries it: the teacher's share of a tutoring
// session is not Maple's sale, so only its commission does.
var registered = func() Policy { p := DefaultPolicy; p.VAT = true; return p }()

func TestOutputVATIsEighteenOneHundredEighteenthsOfAPriceOnceRegistered(t *testing.T) {
	for _, c := range []struct {
		p           Policy
		gross, want int64
	}{
		{registered, 118_000, 18_000},
		{registered, 125_000, 19_068},
		{registered, 320_000, 48_814},
		{registered, 0, 0},
		{DefaultPolicy, 125_000, 0},
	} {
		if got := c.p.OutputVAT(c.gross); got != c.want {
			t.Errorf("VAT %v on %d: %d, want %d", c.p.VAT, c.gross, got, c.want)
		}
	}
}

func TestARegisteredMonthlySubscriptionHoldsItsVATApartFromRevenue(t *testing.T) {
	p := registered
	entries := p.Subscription("momo:tx-9", day, Receipt{Gross: 125_000, Fee: 3_750, Clearing: MobileMoneyClearing, VAT: p.OutputVAT(125_000)})
	expect(t, entries[0], map[string]int64{MobileMoneyClearing: 121_250, GatewayFees: 3_750, B2CRevenue: -105_932, VATOutput: -19_068})
	// The pools share what Maple earned: the price less its VAT and the fee.
	expect(t, entries[1], map[string]int64{AsyncCOGS: 25_546, LiveCOGS: 15_327, AsyncPool: -25_546, LivePool: -15_327})
}

func TestARegisteredTermlyPassDefersOnlyWhatIsNotVAT(t *testing.T) {
	p := registered
	pass := Receipt{Gross: 320_000, Fee: 9_600, Clearing: MobileMoneyClearing, VAT: p.OutputVAT(320_000)}
	expect(t, p.TermlyPass("momo:tx-10", day, pass), map[string]int64{
		MobileMoneyClearing: 310_400, PrepaidGatewayFees: 9_600, DeferredB2C: -271_186, VATOutput: -48_814,
	})
	var earned int64
	for month, want := range []int64{90_396, 90_395, 90_395} {
		e := p.TermlyRecognition("revrec:sub-4", day, pass, month+1, 3)[0]
		expect(t, e, map[string]int64{DeferredB2C: want, B2CRevenue: -want, GatewayFees: 3_200, PrepaidGatewayFees: -3_200})
		earned += want
	}
	if earned != 271_186 {
		t.Errorf("the term earns all that was deferred: %d", earned)
	}
	school := p.DeferredReceipt("bank:inv-3", day, B2BInstitutional, Receipt{Gross: 1_180_000, Clearing: OperatingBank, VAT: 180_000})
	expect(t, school, map[string]int64{OperatingBank: 1_180_000, DeferredB2B: -1_000_000, VATOutput: -180_000})
	month := p.DeferredRecognition("bank:inv-3", day, B2BInstitutional, Receipt{Gross: 1_180_000, Clearing: OperatingBank, VAT: 180_000}, 1, 4)[0]
	expect(t, month, map[string]int64{DeferredB2B: 250_000, B2BRevenue: -250_000})
}

func TestStudyCreditsSpentWhileRegisteredCarryVAT(t *testing.T) {
	p := registered
	sale := p.WalletSale("wallet:spend-1", day, 7, 100_000, 2_000, "Monthly plan")
	expect(t, sale[0], map[string]int64{WalletLiability: 100_000, B2CRevenue: -84_746, VATOutput: -15_254, GatewayFees: 2_000, DeferredWalletFees: -2_000})
	expect(t, p.WalletTermlyPass("wallet:spend-2", day, 7, 100_000, 2_000), map[string]int64{
		WalletLiability: 100_000, DeferredB2C: -84_746, VATOutput: -15_254, PrepaidGatewayFees: 2_000, DeferredWalletFees: -2_000,
	})
}

func TestOnlyMaplesTutoringCommissionCarriesVAT(t *testing.T) {
	paid := Receipt{Gross: 40_000, Fee: 1_200, Clearing: MobileMoneyClearing}
	e := registered.TutoringDelivered("tutoring:booking-5", day, paid, 77)
	expect(t, e, map[string]int64{TutoringEscrow: 38_800, TeacherPayable: -29_100, TutoringCommission: -8_220, VATOutput: -1_480})
}
