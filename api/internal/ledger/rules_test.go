package ledger

import (
	"testing"
	"time"
)

var day = time.Date(2027, time.February, 3, 0, 0, 0, 0, time.UTC)

// amounts reads an entry as account → signed amount (debit positive), summing lines on the same account.
func amounts(t *testing.T, e Entry) map[string]int64 {
	t.Helper()
	if err := e.check(); err != nil {
		t.Fatalf("%s: %v", e.Key, err)
	}
	got := map[string]int64{}
	for _, l := range e.Lines {
		got[l.Account] += l.Debit - l.Credit
	}
	return got
}

func expect(t *testing.T, e Entry, want map[string]int64) {
	t.Helper()
	got := amounts(t, e)
	for account, n := range want {
		if got[account] != n {
			t.Errorf("%s: account %s = %d, want %d", e.Key, account, got[account], n)
		}
	}
	for account := range got {
		if _, ok := want[account]; !ok {
			t.Errorf("%s: unexpected line on %s (%d)", e.Key, account, got[account])
		}
	}
}

func TestFeesAndPoolSharesRoundToTheSpecsFigures(t *testing.T) {
	p := DefaultPolicy
	for _, c := range []struct {
		name      string
		got, want int64
	}{
		{"MoMo fee on 125,000", p.GatewayFee(125_000, MobileMoneyClearing), 3_750},
		{"MoMo fee on 320,000", p.GatewayFee(320_000, MobileMoneyClearing), 9_600},
		{"MoMo fee on 40,000", p.GatewayFee(40_000, MobileMoneyClearing), 1_200},
		{"card fee on 125,000", p.GatewayFee(125_000, CardClearing), 6_000},
		{"App Store SBP commission on 147,059", p.AppStoreCommission(147_059, false), 22_059},
		{"App Store standard commission on 100,000", p.AppStoreCommission(100_000, true), 30_000},
	} {
		if c.got != c.want {
			t.Errorf("%s: %d, want %d", c.name, c.got, c.want)
		}
	}
}

func TestFlowAMonthlySubscription(t *testing.T) {
	entries := DefaultPolicy.Subscription("momo:tx-9", day, Receipt{Gross: 125_000, Fee: 3_750, Clearing: MobileMoneyClearing})
	if len(entries) != 2 {
		t.Fatalf("want revenue and pool accrual, got %d entries", len(entries))
	}
	expect(t, entries[0], map[string]int64{MobileMoneyClearing: 121_250, GatewayFees: 3_750, B2CRevenue: -125_000})
	expect(t, entries[1], map[string]int64{AsyncCOGS: 30_313, LiveCOGS: 18_188, AsyncPool: -30_313, LivePool: -18_188})
	if entries[0].Key != "momo:tx-9" || entries[1].Key != "momo:tx-9:pools" {
		t.Errorf("keys: %q, %q", entries[0].Key, entries[1].Key)
	}
	for _, e := range entries {
		if e.Stream != B2CMarketplace {
			t.Errorf("%s is B2C marketplace: %s", e.Key, e.Stream)
		}
	}
}

func TestFlowBTermlyPassIsDeferredAndRecognizedMonthByMonth(t *testing.T) {
	p := DefaultPolicy
	pass := Receipt{Gross: 320_000, Fee: 9_600, Clearing: MobileMoneyClearing}
	expect(t, p.TermlyPass("momo:tx-10", day, pass), map[string]int64{
		MobileMoneyClearing: 310_400, PrepaidGatewayFees: 9_600, DeferredB2C: -320_000,
	})

	wantRevenue := []int64{106_667, 106_667, 106_666}
	wantAsync := []int64{25_867, 25_867, 25_867}
	wantLive := []int64{15_520, 15_520, 15_520}
	var revenue, fees int64
	for month := 1; month <= 3; month++ {
		entries := p.TermlyRecognition("revrec:sub-4", day.AddDate(0, month, 0), pass, month, 3)
		if len(entries) != 2 {
			t.Fatalf("month %d: want recognition and pool accrual, got %d", month, len(entries))
		}
		expect(t, entries[0], map[string]int64{
			DeferredB2C: wantRevenue[month-1], B2CRevenue: -wantRevenue[month-1], GatewayFees: 3_200, PrepaidGatewayFees: -3_200,
		})
		expect(t, entries[1], map[string]int64{
			AsyncCOGS: wantAsync[month-1], LiveCOGS: wantLive[month-1], AsyncPool: -wantAsync[month-1], LivePool: -wantLive[month-1],
		})
		revenue += wantRevenue[month-1]
		fees += 3_200
	}
	if revenue != 320_000 || fees != 9_600 {
		t.Errorf("the term recognizes all of the pass and its fee: %d, %d", revenue, fees)
	}
}

func TestFlowCAppleInAppPurchaseAndItsSettlement(t *testing.T) {
	p := DefaultPolicy
	sale := AppleSale{Gross: 147_059, USDCents: 3_378, RateMicros: 3_700_000_000}
	entries := p.AppleSubscription("apple:orig-7:2027-02", day, sale)
	if len(entries) != 2 {
		t.Fatalf("want revenue and pool accrual, got %d", len(entries))
	}
	expect(t, entries[0], map[string]int64{AppleReceivable: 125_000, AppStoreCommissions: 22_059, B2CRevenue: -147_059})
	expect(t, entries[1], map[string]int64{AsyncCOGS: 31_250, LiveCOGS: 18_750, AsyncPool: -31_250, LivePool: -18_750})
	if f := entries[0].Lines[0].Foreign; f == nil || f.Currency != "USD" || f.AmountMinor != 3_378 || f.RateMicros != 3_700_000_000 {
		t.Errorf("the receivable keeps the USD amount and rate: %+v", f)
	}

	gain := p.AppleSettlement("apple-payout:p-1", day, AppleSettlement{Booked: 125_000, USDCents: 3_378, RateMicros: 3_750_000_000})
	expect(t, gain, map[string]int64{USDBank: 126_675, AppleReceivable: -125_000, RealizedFX: -1_675})
	loss := p.AppleSettlement("apple-payout:p-2", day, AppleSettlement{Booked: 125_000, USDCents: 3_378, RateMicros: 3_650_000_000})
	expect(t, loss, map[string]int64{USDBank: 123_297, AppleReceivable: -125_000, RealizedFX: 1_703})
	if gain.Stream != Settlement {
		t.Errorf("a settlement carries no revenue: %s", gain.Stream)
	}
}

func TestFlowDTutoringIsHeldInEscrowAndSplitOnDelivery(t *testing.T) {
	p := DefaultPolicy
	teacher := Entity{Kind: EntityTeacher, ID: 77}
	paid := Receipt{Gross: 40_000, Fee: 1_200, Clearing: MobileMoneyClearing}
	held := p.TutoringPaid("tutoring:booking-5", day, paid)
	expect(t, held, map[string]int64{MobileMoneyClearing: 38_800, TutoringEscrow: -38_800})
	if held.Stream != AddonTutoring || held.Metadata["gross"] != int64(40_000) || held.Metadata["fee"] != int64(1_200) {
		t.Errorf("stream and gateway metadata: %s %v", held.Stream, held.Metadata)
	}

	// D1 on delivery: the spec's split of the net, taken out of escrow.
	e := p.TutoringDelivered("tutoring:booking-5", day, paid, teacher.ID)
	expect(t, e, map[string]int64{TutoringEscrow: 38_800, TeacherPayable: -29_100, TutoringCommission: -9_700})
	for _, l := range e.Lines {
		if l.Account == TeacherPayable && (l.Entity == nil || *l.Entity != teacher) {
			t.Errorf("the payable names the teacher: %+v", l.Entity)
		}
	}
	odd := p.TutoringDelivered("tutoring:booking-6", day, Receipt{Gross: 10_001, Fee: 300, Clearing: MobileMoneyClearing}, teacher.ID)
	expect(t, odd, map[string]int64{TutoringEscrow: 9_701, TeacherPayable: -7_275, TutoringCommission: -2_426})

	// A declined session goes back to the number that paid in full; the provider keeps its fee, which Maple bears.
	refund := p.TutoringRefunded("tutoring:booking-7", day, paid)
	expect(t, refund, map[string]int64{TutoringEscrow: 38_800, RefundLoss: 1_200, MobileMoneyClearing: -40_000})
	if refund.Stream != AddonTutoring {
		t.Errorf("a refund stays in the tutoring stream: %s", refund.Stream)
	}
}

func TestFlowEInstitutionalLevyNeverTouchesTheTeacherPools(t *testing.T) {
	p := DefaultPolicy
	school := int64(12)
	expect(t, p.SchoolInvoice("b2b-invoice:inv-1", day, 22_500_000), map[string]int64{B2BReceivable: 22_500_000, DeferredB2B: -22_500_000})
	expect(t, p.SchoolRemittance("b2b-remit:r-1", day, 22_500_000), map[string]int64{OperatingBank: 22_500_000, B2BReceivable: -22_500_000})
	var recognized int64
	for month := 1; month <= 3; month++ {
		e := p.SchoolRecognition("revrec:inv-1", day.AddDate(0, month, 0), 22_500_000, month, 3)
		expect(t, e, map[string]int64{DeferredB2B: 7_500_000, B2BRevenue: -7_500_000})
		recognized += 7_500_000
	}
	if recognized != 22_500_000 {
		t.Errorf("the term recognizes the invoice: %d", recognized)
	}
	expect(t, p.SchoolDirectCollection("b2b-collect:c-1", day, OperatingBank, 25_000_000, 2_500_000, school), map[string]int64{
		OperatingBank: 25_000_000, SchoolRebate: -2_500_000, DeferredB2B: -22_500_000,
	})
	expect(t, p.SchoolRebatePayout("b2b-rebate:c-1", day, 2_500_000, school), map[string]int64{SchoolRebate: 2_500_000, OperatingBank: -2_500_000})
	for _, e := range []Entry{p.SchoolInvoice("k", day, 1), p.SchoolRecognition("k", day, 3, 1, 3)} {
		if e.Stream != B2BInstitutional {
			t.Errorf("%s is B2B institutional: %s", e.Key, e.Stream)
		}
	}
}

func TestSplittingAnAmountKeepsEveryShilling(t *testing.T) {
	for _, c := range []struct {
		total int64
		n     int
		want  []int64
	}{
		{320_000, 3, []int64{106_667, 106_667, 106_666}},
		{9_600, 3, []int64{3_200, 3_200, 3_200}},
		{10, 4, []int64{3, 3, 2, 2}},
	} {
		var sum int64
		for i := 1; i <= c.n; i++ {
			got := share(c.total, i, c.n)
			if got != c.want[i-1] {
				t.Errorf("share(%d, %d, %d) = %d, want %d", c.total, i, c.n, got, c.want[i-1])
			}
			sum += got
		}
		if sum != c.total {
			t.Errorf("shares of %d add to %d", c.total, sum)
		}
	}
}

func TestPoolsSettleOnTheFirstAt2AMKampalaTime(t *testing.T) {
	eat := time.FixedZone("EAT", 3*60*60)
	for _, c := range []struct {
		at   time.Time
		want string
	}{
		{time.Date(2027, 2, 1, 1, 59, 0, 0, eat), "2026-12"},
		{time.Date(2027, 2, 1, 2, 0, 0, 0, eat), "2027-01"},
		{time.Date(2027, 2, 28, 23, 0, 0, 0, eat), "2027-01"},
		{time.Date(2027, 1, 31, 23, 30, 0, 0, time.UTC), "2027-01"}, // 02:30 on 1 February in Kampala
		{time.Date(2027, 1, 1, 5, 0, 0, 0, eat), "2026-12"},
	} {
		if got := DueMonth(c.at).Format("2006-01"); got != c.want {
			t.Errorf("%v: %s, want %s", c.at, got, c.want)
		}
	}
}

// A teacher's payout leaves 2120; above UGX 1,000,000 Maple withholds 6% into 2300 (Edwin, 10 Dec 2026).
func TestAnOlderPolicyWithheldOnlyAboveItsThreshold(t *testing.T) {
	p := DefaultPolicy
	p.WHTThresholdUGX = 1_000_000 // Edwin's 10 Dec rule, before his 12 Dec decision
	resident := TaxProfile{Class: TaxResident, RateBP: ResidentWHTBP}
	expect(t, p.TeacherPayout("payout:big", day, 7, 1_500_000, MobileMoneyClearing, p.WHTFor(resident, 1_500_000)), map[string]int64{
		TeacherPayable: 1_500_000, WithholdingTax: -90_000, MobileMoneyClearing: -1_410_000,
	})
	expect(t, p.TeacherPayout("payout:at", day, 7, 1_000_000, OperatingBank, p.WHTFor(resident, 1_000_000)), map[string]int64{
		TeacherPayable: 1_000_000, OperatingBank: -1_000_000,
	})
}

// Withholding by the teacher's verified profile (Edwin's audit and WHT spec, 12 Dec 2026, sections 4.1 and 4.2;
// phase 27e): 6% of every resident payout, with no threshold (Edwin, 12 Dec 2026); an agency's 6% on the
// VAT-exclusive base; nothing for an exempt teacher; 15% or the treaty rate for a non-resident, held in 2305.
func TestWithholdingFollowsTheTeachersTaxProfile(t *testing.T) {
	p := DefaultPolicy
	cases := []struct {
		name    string
		profile TaxProfile
		gross   int64
		want    WHT
	}{
		{"A resident", TaxProfile{Class: TaxResident, RateBP: 600}, 1_500_000, WHT{Base: 1_500_000, RateBP: 600, Amount: 90_000, Account: WithholdingTax}},
		{"a resident below UGX 1M", TaxProfile{Class: TaxResident, RateBP: 600}, 400_000, WHT{Base: 400_000, RateBP: 600, Amount: 24_000, Account: WithholdingTax}},
		{"B VAT-registered agency", TaxProfile{Class: TaxResidentCompany, VATRegistered: true, RateBP: 600}, 2_360_000,
			WHT{VAT: 360_000, Base: 2_000_000, RateBP: 600, Amount: 120_000, Account: WithholdingTax}},
		{"exempt", TaxProfile{Class: TaxExempt, RateBP: 0}, 1_500_000, WHT{Base: 1_500_000, RateBP: 0, Amount: 0, Account: WithholdingTax}},
		{"C non-resident", TaxProfile{Class: TaxNonResident, RateBP: 1500}, 1_500_000, WHT{Base: 1_500_000, RateBP: 1500, Amount: 225_000, Account: WithholdingNonResident}},
		{"treaty", TaxProfile{Class: TaxNonResident, TreatyCountry: "KE", RateBP: 1000}, 1_500_000, WHT{Base: 1_500_000, RateBP: 1000, Amount: 150_000, Account: WithholdingNonResident}},
	}
	for _, c := range cases {
		if got := p.WHTFor(c.profile, c.gross); got != c.want {
			t.Errorf("%s: %+v, want %+v", c.name, got, c.want)
		}
	}
	nonResident := p.WHTFor(TaxProfile{Class: TaxNonResident, RateBP: 1500}, 1_500_000)
	expect(t, p.TeacherPayout("payout:c", day, 7, 1_500_000, OperatingBank, nonResident), map[string]int64{
		TeacherPayable: 1_500_000, WithholdingNonResident: -225_000, OperatingBank: -1_275_000,
	})
	agency := p.WHTFor(TaxProfile{Class: TaxResidentCompany, VATRegistered: true, RateBP: 600}, 2_360_000)
	expect(t, p.TeacherPayout("payout:b", day, 7, 2_360_000, OperatingBank, agency), map[string]int64{
		TeacherPayable: 2_360_000, WithholdingTax: -120_000, OperatingBank: -2_240_000,
	})
}

// A work-for-hire lesson buyout is Maple's own asset (Edwin's audit and WHT spec, section 4.2 D; phase 27h): 10
// lessons at UGX 150,000 capitalise 1,500,000 in 1610, withhold 6% for URA and pay the rest from the bank.
func TestAWorkForHireBuyoutIsCapitalisedWithWithholding(t *testing.T) {
	p := DefaultPolicy
	resident := p.WHTFor(TaxProfile{Class: TaxResident, RateBP: 600}, 1_500_000)
	expect(t, p.VideoBuyout("buyout:d", day, 7, 1_500_000, OperatingBank, resident), map[string]int64{
		VideoLibrary: 1_500_000, WithholdingTax: -90_000, OperatingBank: -1_410_000,
	})
	nonResident := p.WHTFor(TaxProfile{Class: TaxNonResident, RateBP: 1500}, 1_000_000)
	expect(t, p.VideoBuyout("buyout:nr", day, 7, 1_000_000, OperatingBank, nonResident), map[string]int64{
		VideoLibrary: 1_000_000, WithholdingNonResident: -150_000, OperatingBank: -850_000,
	})
}

// The library is amortised straight-line over 36 months from the month a buyout is made (Sec. 31): each month's
// share goes Dr 5130, Cr 1615, the odd shillings in the earliest months, and the 36 shares add up to the cost.
func TestABuyoutIsAmortisedOverThirtySixMonths(t *testing.T) {
	var sum int64
	for i := 1; i <= VideoAmortisationMonths; i++ {
		sum += VideoAmortisationShare(1_500_010, i)
	}
	if sum != 1_500_010 || VideoAmortisationShare(1_500_010, 1) != 41_667 || VideoAmortisationShare(1_500_010, 36) != 41_666 {
		t.Errorf("the shares: %d, first %d, last %d", sum, VideoAmortisationShare(1_500_010, 1), VideoAmortisationShare(1_500_010, 36))
	}
	if VideoAmortisationShare(1_500_010, 0) != 0 || VideoAmortisationShare(1_500_010, 37) != 0 {
		t.Error("no share outside the 36 months")
	}
	expect(t, VideoAmortisationEntry("amort:video:1:2026-12", day, 41_667), map[string]int64{VideoAmortisationExpense: 41_667, VideoAmortisation: -41_667})
}

// The month 11 accuracy shield (Edwin's audit spec, 12 Dec 2026, section 3 Tier 2, worked example; phase 27j): the
// month 6 estimate must reach 90% of the final tax, or the shortfall attracts a 20% penal tax, so the engine works out
// the floor, the penalty an unrevised estimate would carry and the revised second instalment.
func TestTheMonthElevenShieldMatchesTheSpecsWorkedExample(t *testing.T) {
	s := AccuracyShield(700_000_000, 953_334_713, 350_000_000)
	if s.Floor != 858_001_242 || s.Shortfall != 158_001_242 || s.PenalTax != 31_600_248 || s.RevisedSecond != 603_334_713 || !s.RevisionRequired {
		t.Errorf("the worked example: %+v", s)
	}
	if ok := AccuracyShield(900_000_000, 953_334_713, 450_000_000); ok.RevisionRequired || ok.Shortfall != 0 || ok.PenalTax != 0 || ok.RevisedSecond != 503_334_713 {
		t.Errorf("an estimate above the floor: %+v", ok)
	}
}

// Wear and tear (s. 27, the audit and tax spec 6.3) is a pooled reducing balance: each year the class's rate of the
// pool's written-down value after that year's additions.
func TestWearAndTearIsAPooledReducingBalance(t *testing.T) {
	got := PoolYears(1, []int64{10_000_000, 0, 5_000_000}, []int64{0, 0, 0})
	want := []PoolYear{
		{Class: 1, Opening: 0, Additions: 10_000_000, Allowance: 4_000_000, Closing: 6_000_000},
		{Class: 1, Opening: 6_000_000, Additions: 0, Allowance: 2_400_000, Closing: 3_600_000},
		{Class: 1, Opening: 3_600_000, Additions: 5_000_000, Allowance: 3_440_000, Closing: 5_160_000},
	}
	if len(got) != len(want) {
		t.Fatalf("pool years: %+v", got)
	}
	for i := range want {
		if got[i] != want[i] {
			t.Errorf("year %d: want %+v, got %+v", i+1, want[i], got[i])
		}
	}
	if rate := WearAndTearRateBP(3); rate != 2000 {
		t.Errorf("class 3 rate: %d", rate)
	}
	if c := FixedAssetCapitalisation("k", day, "EXP-1", AdminOperationExpense, 4_000_000); amounts(t, c)[FixedAssets] != 4_000_000 || amounts(t, c)[AdminOperationExpense] != -4_000_000 {
		t.Errorf("capitalisation: %+v", c)
	}
	if d := DepreciationEntry("k", day, 1_000); amounts(t, d)[DepreciationExpense] != 1_000 || amounts(t, d)[AccumulatedDepreciation] != -1_000 {
		t.Errorf("depreciation: %+v", d)
	}
}

// Proceeds from equipment sold leave its pool; a pool driven below zero is a balancing charge, taxed, and the pool
// starts again from nothing (s. 27).
func TestSaleProceedsLeaveThePoolAndAnOversaleIsCharged(t *testing.T) {
	got := PoolYears(3, []int64{10_000_000, 0}, []int64{2_000_000, 9_000_000})
	want := []PoolYear{
		{Class: 3, Opening: 0, Additions: 10_000_000, Disposals: 2_000_000, Allowance: 1_600_000, Closing: 6_400_000},
		{Class: 3, Opening: 6_400_000, Additions: 0, Disposals: 9_000_000, BalancingCharge: 2_600_000, Closing: 0},
	}
	for i := range want {
		if got[i] != want[i] {
			t.Errorf("year %d: want %+v, got %+v", i+1, want[i], got[i])
		}
	}
	// Cost 1,000,000, depreciated 300,000, sold for 600,000: a loss of 100,000.
	e := DisposalEntry("k", day, "1", 1_000_000, 300_000, 600_000)
	if a := amounts(t, e); a[AccumulatedDepreciation] != 300_000 || a[OperatingBank] != 600_000 || a[FixedAssets] != -1_000_000 || a[DisposalGainLoss] != 100_000 {
		t.Errorf("the disposal: %v", a)
	}
	if a := amounts(t, DisposalEntry("k", day, "1", 1_000_000, 300_000, 0)); a[DisposalGainLoss] != 700_000 || a[OperatingBank] != 0 {
		t.Errorf("scrapped for nothing: %v", a)
	}
}
