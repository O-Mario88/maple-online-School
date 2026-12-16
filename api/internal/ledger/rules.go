package ledger

import (
	"errors"
	"fmt"
	"time"
)

// Policy holds the rates the posting rules use, in basis points (1/100 of a percent). The figures are Edwin's
// ledger spec of 10 Dec 2026; a later phase keeps them as dated policy rows so a change applies from a date on.
type Policy struct {
	MoMoFeeBP          int64
	CardFeeBP          int64
	AppStoreSBPBP      int64
	AppStoreStandardBP int64
	AsyncPoolBP        int64
	LivePoolBP         int64
	// TutorShareBP is the teacher's share of a tutoring or marking add-on's net; Maple keeps the rest.
	TutorShareBP int64
	// WHTBP is the resident withholding rate on a teacher's payout above WHTThresholdUGX. Edwin set 6% over UGX 1
	// million on 10 Dec 2026, then 6% of every resident payout, no threshold, on 12 Dec 2026 (the dated policy row).
	WHTBP           int64
	WHTThresholdUGX int64
	// VAT is whether Maple is registered for VAT on the policy's date (a verified maple_vat_registration that has
	// started): its sales then hold 18/118 of output VAT in 2330.
	VAT bool
}

var DefaultPolicy = Policy{
	MoMoFeeBP: 300, CardFeeBP: 480, AppStoreSBPBP: 1500, AppStoreStandardBP: 3000,
	AsyncPoolBP: 2500, LivePoolBP: 1500, TutorShareBP: 7500, WHTBP: 600, WHTThresholdUGX: 0,
}

// vatBP is Uganda's VAT rate: an agency's VAT-inclusive invoice holds gross × 18/118 of VAT.
const vatBP = 1800

// OutputVAT is the VAT held in a VAT-inclusive price of Maple's own supply, gross × 18/118 rounded half up, or
// nothing while Maple is not registered.
func (p Policy) OutputVAT(gross int64) int64 {
	if !p.VAT {
		return 0
	}
	return (gross*vatBP + (basisPoints+vatBP)/2) / (basisPoints + vatBP)
}

// WHT is the withholding tax on one payout: the VAT-exclusive base it is worked on, the rate, the amount kept back
// and the account it waits in for URA (2300 resident, 2305 non-resident).
type WHT struct {
	VAT     int64
	Base    int64
	RateBP  int64
	Amount  int64
	Account string
}

// WHTFor works out the withholding on a payout of gross to a teacher with profile (the audit and WHT spec, sections
// 4.1 and 4.2): residents at the policy's rate above its threshold, an agency on the VAT-exclusive base, nothing for
// an exempt teacher, and a non-resident at 15% or the treaty rate, final, in 2305.
func (p Policy) WHTFor(profile TaxProfile, gross int64) WHT {
	w := WHT{Base: gross, Account: WithholdingTax}
	if profile.VATRegistered {
		w.VAT = (gross*vatBP + (basisPoints+vatBP)/2) / (basisPoints + vatBP)
		w.Base = gross - w.VAT
	}
	switch profile.Class {
	case TaxNonResident:
		w.RateBP, w.Account = profile.RateBP, WithholdingNonResident
	case TaxExempt:
		w.RateBP = 0
	default:
		w.RateBP = p.WHTBP
		if gross <= p.WHTThresholdUGX {
			w.RateBP = 0
		}
	}
	w.Amount = ofBP(w.Base, w.RateBP)
	return w
}

// TeacherPayout pays a teacher what 2120 holds for them, through paidFrom (the operating bank or a clearing
// account), keeping the withholding tax for URA.
func (p Policy) TeacherPayout(key string, date time.Time, teacher, gross int64, paidFrom string, wht WHT) Entry {
	return Entry{Key: key, Stream: Settlement, Date: date, Description: "Teacher payout", SourceType: "teacher_payout",
		Metadata: map[string]any{"gross": gross, "withholding": wht.Amount, "wht_base": wht.Base, "wht_rate_bp": wht.RateBP},
		Lines: lines(
			Line{Account: TeacherPayable, Debit: gross, Entity: &Entity{Kind: EntityTeacher, ID: teacher}},
			Line{Account: wht.Account, Credit: wht.Amount}, Line{Account: paidFrom, Credit: gross - wht.Amount},
		)}
}

// VideoAmortisationMonths is the video library's useful life for Sec. 31 straight-line amortisation.
const VideoAmortisationMonths = 36

// VideoBuyout capitalises a work-for-hire lesson buyout of gross from a teacher in 1610 (the audit and WHT spec,
// section 4.2 D), keeping the withholding for URA and paying the rest from paidFrom.
func (p Policy) VideoBuyout(key string, date time.Time, teacher, gross int64, paidFrom string, wht WHT) Entry {
	return Entry{Key: key, Stream: Settlement, Date: date, Description: "Work-for-hire lesson buyout", SourceType: "video_buyout",
		Metadata: map[string]any{"teacher": teacher, "gross": gross, "withholding": wht.Amount, "wht_base": wht.Base, "wht_rate_bp": wht.RateBP},
		Lines: lines(
			Line{Account: VideoLibrary, Debit: gross},
			Line{Account: wht.Account, Credit: wht.Amount}, Line{Account: paidFrom, Credit: gross - wht.Amount},
		)}
}

// VideoAmortisationShare is the month-th (from 1, the month of the buyout) of the 36 straight-line shares of cost,
// the odd shillings in the earliest months; 0 outside the 36 months.
func VideoAmortisationShare(cost int64, month int) int64 {
	if month < 1 || month > VideoAmortisationMonths {
		return 0
	}
	return share(cost, month, VideoAmortisationMonths)
}

// VideoAmortisationEntry is a month's amortisation of the video library: Dr 5130, Cr 1615.
func VideoAmortisationEntry(key string, date time.Time, amount int64) Entry {
	return Entry{Key: key, Stream: Settlement, Date: date, Description: "Video library amortisation", SourceType: "video_amortisation",
		Lines: lines(Line{Account: VideoAmortisationExpense, Debit: amount}, Line{Account: VideoAmortisation, Credit: amount})}
}

const basisPoints = 10_000

// ofBP is amount × bp / 10,000, rounded half up (the spec's accruals: 25% of 121,250 is 30,313).
func ofBP(amount, bp int64) int64 {
	return (amount*bp + basisPoints/2) / basisPoints
}

// share is the i-th of n near-equal parts of total (i from 1); earlier parts take the odd shillings, so the parts
// always add up to total (320,000 over three months: 106,667, 106,667, 106,666).
func share(total int64, i, n int) int64 {
	part := total / int64(n)
	if int64(i) <= total%int64(n) {
		part++
	}
	return part
}

// GatewayFee is the expected processing fee on a gross amount paid into a clearing account.
func (p Policy) GatewayFee(gross int64, clearing string) int64 {
	if clearing == CardClearing {
		return ofBP(gross, p.CardFeeBP)
	}
	return ofBP(gross, p.MoMoFeeBP)
}

// AppStoreCommission is Apple's commission: the Small Business Program rate, or the standard rate.
func (p Policy) AppStoreCommission(gross int64, standard bool) int64 {
	if standard {
		return ofBP(gross, p.AppStoreStandardBP)
	}
	return ofBP(gross, p.AppStoreSBPBP)
}

// Receipt is money a payment provider confirmed: the gross the payer paid, the provider's fee, the clearing
// account it lands in (1010 mobile money, 1020 card) and the output VAT the gross holds (none before Maple's VAT
// registration).
type Receipt struct {
	Gross    int64
	Fee      int64
	Clearing string
	VAT      int64
}

func (r Receipt) net() int64 { return r.Gross - r.Fee }

// earned is what of the gross is Maple's revenue: all but its VAT.
func (r Receipt) earned() int64 { return r.Gross - r.VAT }

// lines drops zero amounts, so an entry never carries an empty side.
func lines(all ...Line) []Line {
	out := make([]Line, 0, len(all))
	for _, l := range all {
		if l.Debit != 0 || l.Credit != 0 {
			out = append(out, l)
		}
	}
	return out
}

// poolAccrual sets aside the teacher pools' capped shares of B2C net recognized revenue (Flow A2, B2, C2).
func (p Policy) poolAccrual(key string, date time.Time, net int64) Entry {
	async, live := ofBP(net, p.AsyncPoolBP), ofBP(net, p.LivePoolBP)
	return Entry{Key: key + ":pools", Stream: B2CMarketplace, Date: date,
		Description: fmt.Sprintf("Teacher pools on net revenue of UGX %d", net),
		Lines: lines(
			Line{Account: AsyncCOGS, Debit: async}, Line{Account: LiveCOGS, Debit: live},
			Line{Account: AsyncPool, Credit: async}, Line{Account: LivePool, Credit: live},
		)}
}

// Subscription posts a monthly B2C subscription when its payment succeeds (Flow A1) and accrues the pools (A2).
func (p Policy) Subscription(key string, date time.Time, r Receipt) []Entry {
	revenue := Entry{Key: key, Stream: B2CMarketplace, Date: date, Description: "Monthly subscription",
		Lines: lines(
			Line{Account: r.Clearing, Debit: r.net()}, Line{Account: GatewayFees, Debit: r.Fee},
			Line{Account: B2CRevenue, Credit: r.earned()}, Line{Account: VATOutput, Credit: r.VAT},
		)}
	return []Entry{revenue, p.poolAccrual(key, date, r.earned()-r.Fee)}
}

// TermlyPass defers a Termly Pass paid up front, with its fee held as a prepayment (Flow B1). Nothing reaches the
// pools until a month is recognized.
func (p Policy) TermlyPass(key string, date time.Time, r Receipt) Entry {
	return Entry{Key: key, Stream: B2CMarketplace, Date: date, Description: "Termly Pass paid",
		Lines: lines(
			Line{Account: r.Clearing, Debit: r.net()}, Line{Account: PrepaidGatewayFees, Debit: r.Fee},
			Line{Account: DeferredB2C, Credit: r.earned()}, Line{Account: VATOutput, Credit: r.VAT},
		)}
}

// TermlyRecognition earns month (1 to months) of a Termly Pass and its fee, and accrues the pools on that month's
// net (Flow B2). The early months take any odd shilling, so the term recognizes the whole pass.
func (p Policy) TermlyRecognition(key string, date time.Time, r Receipt, month, months int) []Entry {
	gross, fee := share(r.earned(), month, months), share(r.Fee, month, months)
	key = fmt.Sprintf("%s:m%d", key, month)
	revenue := Entry{Key: key, Stream: B2CMarketplace, Date: date,
		Description: fmt.Sprintf("Termly Pass month %d of %d", month, months),
		Lines: lines(
			Line{Account: DeferredB2C, Debit: gross}, Line{Account: B2CRevenue, Credit: gross},
			Line{Account: GatewayFees, Debit: fee}, Line{Account: PrepaidGatewayFees, Credit: fee},
		)}
	return []Entry{revenue, p.poolAccrual(key, date, gross-fee)}
}

// DeferredReceipt holds a payment that is earned over several months: a B2C Termly Pass (Flow B1) or a school's
// subscription paid in advance, with the fee held as a prepayment either way.
func (p Policy) DeferredReceipt(key string, date time.Time, stream Stream, r Receipt) Entry {
	if stream == B2CMarketplace {
		return p.TermlyPass(key, date, r)
	}
	return Entry{Key: key, Stream: B2BInstitutional, Date: date, Description: "School subscription paid in advance",
		Lines: lines(
			Line{Account: r.Clearing, Debit: r.net()}, Line{Account: PrepaidGatewayFees, Debit: r.Fee},
			Line{Account: DeferredB2B, Credit: r.earned()}, Line{Account: VATOutput, Credit: r.VAT},
		)}
}

// DeferredRecognition earns month (1 to months) of a deferred payment. Only a B2C pass accrues the teacher pools.
func (p Policy) DeferredRecognition(key string, date time.Time, stream Stream, r Receipt, month, months int) []Entry {
	if stream == B2CMarketplace {
		return p.TermlyRecognition(key, date, r, month, months)
	}
	gross, fee := share(r.earned(), month, months), share(r.Fee, month, months)
	return []Entry{{Key: fmt.Sprintf("%s:m%d", key, month), Stream: B2BInstitutional, Date: date,
		Description: fmt.Sprintf("School subscription month %d of %d", month, months),
		Lines: lines(
			Line{Account: DeferredB2B, Debit: gross}, Line{Account: B2BRevenue, Credit: gross},
			Line{Account: GatewayFees, Debit: fee}, Line{Account: PrepaidGatewayFees, Credit: fee},
		)}}
}

// AppleSale is an App Store subscription: the grossed-up shilling price, and Apple's proceeds in US cents at the
// Bank of Uganda rate of the day (shillings per dollar × 1e6).
type AppleSale struct {
	Gross      int64
	Standard   bool
	USDCents   int64
	RateMicros int64
}

// AppleSubscription posts an in-app purchase (Flow C1) and accrues the pools on its net (C2).
func (p Policy) AppleSubscription(key string, date time.Time, s AppleSale) []Entry {
	commission := p.AppStoreCommission(s.Gross, s.Standard)
	net := s.Gross - commission
	revenue := Entry{Key: key, Stream: B2CMarketplace, Date: date, Description: "App Store subscription",
		Metadata: map[string]any{"usd_cents": s.USDCents, "fx_rate_micros": s.RateMicros},
		Lines: lines(
			Line{Account: AppleReceivable, Debit: net, Foreign: &Foreign{Currency: "USD", AmountMinor: s.USDCents, RateMicros: s.RateMicros}},
			Line{Account: AppStoreCommissions, Debit: commission},
			Line{Account: B2CRevenue, Credit: s.Gross},
		)}
	return []Entry{revenue, p.poolAccrual(key, date, net)}
}

// AppleSettlement is Apple paying out receivables booked at Booked shillings, received as USDCents at the rate of
// the settlement day.
type AppleSettlement struct {
	Booked     int64
	USDCents   int64
	RateMicros int64
}

const centsTimesMicros = 100 * 1_000_000

// AppleSettlement moves settled receivables into the dollar account at the day's rate, booking the difference
// from the original rate as realized FX (Flow C3).
func (p Policy) AppleSettlement(key string, date time.Time, s AppleSettlement) Entry {
	settled := (s.USDCents*s.RateMicros + centsTimesMicros/2) / centsTimesMicros
	bookedRate := (s.Booked*centsTimesMicros + s.USDCents/2) / s.USDCents
	gain := settled - s.Booked
	fx := Line{Account: RealizedFX, Credit: gain}
	if gain < 0 {
		fx = Line{Account: RealizedFX, Debit: -gain}
	}
	return Entry{Key: key, Stream: Settlement, Date: date, Description: "App Store payout",
		Lines: lines(
			Line{Account: USDBank, Debit: settled, Foreign: &Foreign{Currency: "USD", AmountMinor: s.USDCents, RateMicros: s.RateMicros}},
			Line{Account: AppleReceivable, Credit: s.Booked, Foreign: &Foreign{Currency: "USD", AmountMinor: s.USDCents, RateMicros: bookedRate}},
			fx,
		)}
}

// TutoringPaid holds a tutoring or marking add-on's net receipt in escrow until the session is delivered (the
// cash side of Flow D). The gross and fee stay in the metadata for gateway reconciliation.
func (p Policy) TutoringPaid(key string, date time.Time, r Receipt) Entry {
	return Entry{Key: key + ":paid", Stream: AddonTutoring, Date: date, Description: "Tutoring paid, held until delivered",
		Metadata: map[string]any{"gross": r.Gross, "fee": r.Fee},
		Lines:    lines(Line{Account: r.Clearing, Debit: r.net()}, Line{Account: TutoringEscrow, Credit: r.net()})}
}

// TutoringDelivered splits a delivered session's net out of escrow: the teacher's share to their payable, Maple's
// commission the rest (Flow D1). Maple acts as agent, so only its commission is revenue, and only the commission
// holds output VAT once Maple is registered; the teacher's share is rounded down, so any odd shilling is Maple's.
func (p Policy) TutoringDelivered(key string, date time.Time, r Receipt, teacher int64) Entry {
	net := r.net()
	teacherShare := net * p.TutorShareBP / basisPoints
	vat := p.OutputVAT(net - teacherShare)
	return Entry{Key: key + ":delivered", Stream: AddonTutoring, Date: date, Description: "Tutoring delivered",
		Metadata: map[string]any{"gross": r.Gross, "fee": r.Fee},
		Lines: lines(
			Line{Account: TutoringEscrow, Debit: net},
			Line{Account: TeacherPayable, Credit: teacherShare, Entity: &Entity{Kind: EntityTeacher, ID: teacher}},
			Line{Account: TutoringCommission, Credit: net - teacherShare - vat}, Line{Account: VATOutput, Credit: vat},
		)}
}

// TutoringRefunded returns an undelivered session's gross to the number that paid. The provider keeps its fee, so
// Maple bears it as an unrecovered refund gateway loss (5030).
func (p Policy) TutoringRefunded(key string, date time.Time, r Receipt) Entry {
	return Entry{Key: key + ":refunded", Stream: AddonTutoring, Date: date, Description: "Tutoring refunded",
		Metadata: map[string]any{"gross": r.Gross, "fee": r.Fee},
		Lines: lines(
			Line{Account: TutoringEscrow, Debit: r.net()}, Line{Account: RefundLoss, Debit: r.Fee},
			Line{Account: r.Clearing, Credit: r.Gross},
		)}
}

// SchoolInvoice bills a partner school its termly licence (Flow E1).
func (p Policy) SchoolInvoice(key string, date time.Time, amount int64) Entry {
	return Entry{Key: key, Stream: B2BInstitutional, Date: date, Description: "School termly licence invoiced",
		Lines: lines(Line{Account: B2BReceivable, Debit: amount}, Line{Account: DeferredB2B, Credit: amount})}
}

// SchoolRemittance is a school's bank transfer against its invoice (Flow E1).
func (p Policy) SchoolRemittance(key string, date time.Time, amount int64) Entry {
	return Entry{Key: key, Stream: B2BInstitutional, Date: date, Description: "School remittance received",
		Lines: lines(Line{Account: OperatingBank, Debit: amount}, Line{Account: B2BReceivable, Credit: amount})}
}

// SchoolRecognition earns month (1 to months) of a school's termly licence (Flow E1). It never reaches the pools.
func (p Policy) SchoolRecognition(key string, date time.Time, total int64, month, months int) Entry {
	amount := share(total, month, months)
	return Entry{Key: fmt.Sprintf("%s:m%d", key, month), Stream: B2BInstitutional, Date: date,
		Description: fmt.Sprintf("School licence month %d of %d", month, months),
		Lines:       lines(Line{Account: DeferredB2B, Debit: amount}, Line{Account: B2BRevenue, Credit: amount})}
}

// SchoolDirectCollection is Maple collecting a school's parent levy itself: the school's rebate is owed to it and
// the rest deferred (Flow E2).
func (p Policy) SchoolDirectCollection(key string, date time.Time, cash string, gross, rebate, school int64) Entry {
	return Entry{Key: key, Stream: B2BInstitutional, Date: date, Description: "Parent levy collected for a school",
		Lines: lines(
			Line{Account: cash, Debit: gross},
			Line{Account: SchoolRebate, Credit: rebate, Entity: &Entity{Kind: EntitySchool, ID: school}},
			Line{Account: DeferredB2B, Credit: gross - rebate},
		)}
}

// SchoolRebatePayout pays a school the rebate it is owed (Flow E2).
func (p Policy) SchoolRebatePayout(key string, date time.Time, amount, school int64) Entry {
	return Entry{Key: key, Stream: B2BInstitutional, Date: date, Description: "School rebate paid",
		Lines: lines(
			Line{Account: SchoolRebate, Debit: amount, Entity: &Entity{Kind: EntitySchool, ID: school}},
			Line{Account: OperatingBank, Credit: amount},
		)}
}

// expenseAccounts are where each category of Maple Command's bills is expensed.
var expenseAccounts = map[string]string{
	"Cloud & Infra": CloudInfraExpense, "Software & AI": SoftwareAIExpense, "Salaries & Benefits": SalariesExpense,
	"Marketing & Growth": MarketingExpense, "Contractors & Services": ContractorsExpense, "Admin & Operations": AdminOperationExpense,
}

// ErrExpenseCategory is a bill whose category has no expense account.
var ErrExpenseCategory = errors.New("the bill's category has no expense account")

// MapleExpense posts a bill Maple paid from its operating bank (phase 27j): Dr its category's expense, Cr 1000 what
// was sent, and Cr 2300 or 2305 the withholding kept back for URA when the bill pays for a person's services.
func MapleExpense(key string, date time.Time, ref, category string, amount int64, method string, wht WHT) (Entry, error) {
	account, ok := expenseAccounts[category]
	if !ok {
		return Entry{}, fmt.Errorf("%w: %q", ErrExpenseCategory, category)
	}
	meta := map[string]any{"category": category, "method": method}
	if wht.Amount > 0 {
		meta["withholding"], meta["wht_base"], meta["wht_rate_bp"] = wht.Amount, wht.Base, wht.RateBP
	}
	return Entry{Key: key, Stream: Settlement, Date: date, Description: "Bill paid: " + ref, SourceType: "maple_expense", SourceID: ref,
		Metadata: meta,
		Lines: lines(Line{Account: account, Debit: amount}, Line{Account: OperatingBank, Credit: amount - wht.Amount},
			Line{Account: wht.Account, Credit: wht.Amount})}, nil
}
