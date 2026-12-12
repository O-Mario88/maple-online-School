package books

import (
	"context"
	"fmt"
	"math"
	"net/http"
	"time"

	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// Maple Command › Finance › Teacher Payables & Liability Register. Every earning creates a payable, payouts reduce it
// and adjustments post journal entries. What a teacher is owed (earned less paid) is kept apart from what they may
// withdraw now: a rolling reserve, earnings under dispute and a hold for a missing requirement stay owed and visible
// until they are released. The page's figures are the register's records plus what was brought forward from before
// them (maple_brought_forward, page "teacher-payables", period "all").

const (
	teacherPayablesPath = "/api/v1/command/teacher-payables/"
	teacherPayablesPage = "teacher-payables"
	// MinTeacherPayout is the smallest payout Maple sends.
	MinTeacherPayout int64 = 50_000
	// TeacherReserveRate is the share of each earning held back as a rolling reserve.
	TeacherReserveRate = 0.05
	// DualApprovalPayout is the batch total above which a second admin must approve.
	DualApprovalPayout    int64 = 2_000_000
	payableMonths               = 12
	trendMeasure                = "trend:"
	payoutBatchesShownFor       = 7 * 24 * time.Hour

	statusEligible     = "Eligible"
	statusBelowMinimum = "Below Minimum"
	statusOnHold       = "On Hold"
	statusDispute      = "Dispute"

	accountEarnings = "5100 Teacher Earnings"
	accountPayables = "2300 Teacher Payables"
	accountBank     = "1100 Bank – Payouts"
)

// payoutMethod is how a teacher's saved payout method is shown, by its provider.
var payoutMethod = map[string]string{"mtn": "Mobile Money", "airtel": "Mobile Money", "mpesa": "M-Pesa", "bank": "Bank Transfer"}

// PayableTeacher is one teacher on the register. Earned and paid are to date; owed is earned less paid, awaiting is
// owed less the reserve, any dispute and withdrawals waiting for approval, and withdrawable is what can be paid out now.
type PayableTeacher struct {
	ID              int64  `json:"id"`
	Code            string `json:"code"`
	Name            string `json:"name"`
	Subject         string `json:"subject"`
	PhotoURL        string `json:"photo_url"`
	Sessions        int64  `json:"sessions"`
	EarnedUGX       int64  `json:"earned_ugx"`
	PaidUGX         int64  `json:"paid_ugx"`
	OwedUGX         int64  `json:"owed_ugx"`
	AwaitingUGX     int64  `json:"awaiting_ugx"`
	ReserveUGX      int64  `json:"reserve_ugx"`
	DisputeUGX      int64  `json:"dispute_ugx"`
	Hold            string `json:"hold"`
	Status          string `json:"status"`
	WithdrawableUGX int64  `json:"withdrawable_ugx"`
	Method          string `json:"method"`
	// provider and destination are the saved payout method's rail (mtn, airtel, mpesa, bank) and number, kept off the page.
	provider    string
	destination string
}

// PayableFigures are the register's totals. Earned and paid are this year to today; previous is the same days of
// last year. Pending is the teachers owed less than the minimum payout; on hold counts holds and disputes.
type PayableFigures struct {
	EarnedUGX         int64 `json:"earned_ugx"`
	PaidUGX           int64 `json:"paid_ugx"`
	PreviousEarnedUGX int64 `json:"previous_earned_ugx"`
	PreviousPaidUGX   int64 `json:"previous_paid_ugx"`
	AwaitingUGX       int64 `json:"awaiting_ugx"`
	ReserveUGX        int64 `json:"reserve_ugx"`
	DisputeUGX        int64 `json:"dispute_ugx"`
	LiabilityUGX      int64 `json:"liability_ugx"`
	Teachers          int64 `json:"teachers"`
	Eligible          int64 `json:"eligible"`
	Pending           int64 `json:"pending"`
	OnHold            int64 `json:"on_hold"`
}

// PayableMonth is one month of the trend: earned and paid in it, and what was outstanding at its end.
type PayableMonth struct {
	Month          string `json:"month"`
	Label          string `json:"label"`
	EarningsUGX    int64  `json:"earnings_ugx"`
	PayoutsUGX     int64  `json:"payouts_ugx"`
	OutstandingUGX int64  `json:"outstanding_ugx"`
}

// PayoutBatch is a planned or recently paid payout batch.
type PayoutBatch struct {
	Reference    string `json:"reference"`
	ScheduledOn  string `json:"scheduled_on"`
	Status       string `json:"status"`
	Teachers     int32  `json:"teachers"`
	AmountUGX    int64  `json:"amount_ugx"`
	PaidTeachers int32  `json:"paid_teachers"`
	PaidUGX      int64  `json:"paid_ugx"`
	Channel      string `json:"channel"`
}

// TeacherPayablesPage is the register as the page shows it.
type TeacherPayablesPage struct {
	AsOf    string         `json:"as_of"`
	Figures PayableFigures `json:"figures"`
	Trend   []PayableMonth `json:"trend"`
	Batches []PayoutBatch  `json:"batches"`
	// AwaitingBatches are batches above the limit waiting for their second approver (phase 27f).
	AwaitingBatches      []AwaitingBatch  `json:"awaiting_batches"`
	Approvers            []string         `json:"approvers"`
	Teachers             []PayableTeacher `json:"teachers"`
	MinPayoutUGX         int64            `json:"min_payout_ugx"`
	ReserveRate          float64          `json:"reserve_rate"`
	DualApprovalAboveUGX int64            `json:"dual_approval_above_ugx"`
}

// payableOf works out a teacher's standing from what the register holds.
func payableOf(x dbgen.TeacherPayableRegisterRow) PayableTeacher {
	t := PayableTeacher{ID: x.TeacherID, Code: x.Code, Name: x.Name, Subject: x.Subject, PhotoURL: photo(x.PhotoKey), Sessions: x.Sessions,
		EarnedUGX: x.EarnedUgx, PaidUGX: x.PaidUgx, ReserveUGX: x.ReserveUgx, DisputeUGX: x.DisputeUgx, Hold: x.Hold, Method: payoutMethod[x.Method],
		provider: x.Method, destination: x.Destination}
	t.OwedUGX = max(0, t.EarnedUGX-t.PaidUGX)
	// A withdrawal the teacher asked for and Maple hasn't paid yet is set aside, so it can't be paid twice.
	t.AwaitingUGX = max(0, t.OwedUGX-t.ReserveUGX-t.DisputeUGX-x.RequestedUgx)
	switch {
	case t.DisputeUGX > 0:
		t.Status = statusDispute
	case t.Hold != "":
		t.Status = statusOnHold
	case t.AwaitingUGX >= MinTeacherPayout:
		t.Status, t.WithdrawableUGX = statusEligible, t.AwaitingUGX
	default:
		t.Status = statusBelowMinimum
	}
	return t
}

// registerFigures totals the register and adds what was brought forward.
func registerFigures(list []PayableTeacher, f forwardOf) PayableFigures {
	all := func(m string) int64 { return f.get(m, allPeriods) }
	out := PayableFigures{
		EarnedUGX: all("earned"), PaidUGX: all("paid"), PreviousEarnedUGX: all("previous:earned"), PreviousPaidUGX: all("previous:paid"),
		AwaitingUGX: all("awaiting"), ReserveUGX: all("reserve"), DisputeUGX: all("dispute"),
		Teachers: all("teachers") + int64(len(list)), Eligible: all("eligible"), Pending: all("pending"), OnHold: all("on_hold"),
	}
	for _, t := range list {
		out.AwaitingUGX += t.AwaitingUGX
		out.ReserveUGX += t.ReserveUGX
		out.DisputeUGX += t.DisputeUGX
		switch {
		case t.Status == statusEligible:
			out.Eligible++
		case t.Status == statusOnHold || t.Status == statusDispute:
			out.OnHold++
		case t.OwedUGX > 0:
			out.Pending++
		}
	}
	out.LiabilityUGX = out.AwaitingUGX + out.ReserveUGX + out.DisputeUGX
	return out
}

// trend is the twelve months to today's: each month's earnings and payouts, and what was outstanding at its end,
// with what was brought forward for the month (trend:NN:<measure>, NN months before this one).
func trend(months []dbgen.TeacherPayableMonthsRow, f forwardOf, today time.Time) []PayableMonth {
	first := time.Date(today.Year(), today.Month(), 1, 0, 0, 0, 0, time.UTC).AddDate(0, 1-payableMonths, 0)
	var outstanding int64
	flows := map[string]dbgen.TeacherPayableMonthsRow{}
	for _, m := range months {
		if m.Month < first.Format("2006-01") {
			outstanding += m.EarnedUgx - m.PaidUgx
			continue
		}
		flows[m.Month] = m
	}
	out := make([]PayableMonth, 0, payableMonths)
	for i := range payableMonths {
		at := first.AddDate(0, i, 0)
		key, ago := at.Format("2006-01"), fmt.Sprintf("%s%02d:", trendMeasure, payableMonths-1-i)
		m := flows[key]
		outstanding += m.EarnedUgx - m.PaidUgx
		out = append(out, PayableMonth{Month: key, Label: at.Format("Jan"),
			EarningsUGX:    m.EarnedUgx + f.get(ago+"earnings", allPeriods),
			PayoutsUGX:     m.PaidUgx + f.get(ago+"payouts", allPeriods),
			OutstandingUGX: max(0, outstanding) + f.get(ago+"outstanding", allPeriods)})
	}
	return out
}

func payoutBatches(rows []dbgen.TeacherPayoutBatchListRow) []PayoutBatch {
	out := make([]PayoutBatch, 0, len(rows))
	for _, b := range rows {
		out = append(out, PayoutBatch{Reference: b.Reference, ScheduledOn: day(b.ScheduledOn), Status: b.Status, Teachers: b.Teachers,
			AmountUGX: b.AmountUgx, PaidTeachers: b.PaidTeachers, PaidUGX: b.PaidUgx, Channel: b.Channel})
	}
	return out
}

// register reads every teacher on the register, or only the one asked for.
func register(ctx context.Context, q *dbgen.Queries, teacher int64) ([]PayableTeacher, error) {
	rows, err := q.TeacherPayableRegister(ctx, pgtype.Int8{Int64: teacher, Valid: teacher != 0})
	if err != nil {
		return nil, fmt.Errorf("the register: %w", err)
	}
	out := make([]PayableTeacher, 0, len(rows))
	for _, x := range rows {
		out = append(out, payableOf(x))
	}
	return out, nil
}

// teacherPayablesOn is the register as it stands today, for the admin me (0 for none).
func teacherPayablesOn(ctx context.Context, db dbgen.DBTX, f forwardOf, today time.Time, me int64) (TeacherPayablesPage, error) {
	q := dbgen.New(db)
	list, err := register(ctx, q, 0)
	if err != nil {
		return TeacherPayablesPage{}, err
	}
	jan1 := time.Date(today.Year(), time.January, 1, 0, 0, 0, 0, time.UTC)
	tomorrow := today.AddDate(0, 0, 1)
	year, err := q.TeacherPayableFlows(ctx, dbgen.TeacherPayableFlowsParams{Since: eatMidnight(jan1), Until: eatMidnight(tomorrow)})
	if err != nil {
		return TeacherPayablesPage{}, fmt.Errorf("this year's flows: %w", err)
	}
	last, err := q.TeacherPayableFlows(ctx, dbgen.TeacherPayableFlowsParams{Since: eatMidnight(jan1.AddDate(-1, 0, 0)), Until: eatMidnight(tomorrow.AddDate(-1, 0, 0))})
	if err != nil {
		return TeacherPayablesPage{}, fmt.Errorf("last year's flows: %w", err)
	}
	months, err := q.TeacherPayableMonths(ctx)
	if err != nil {
		return TeacherPayablesPage{}, fmt.Errorf("the monthly flows: %w", err)
	}
	batches, err := q.TeacherPayoutBatchList(ctx, pgtype.Timestamptz{Time: time.Now().Add(-payoutBatchesShownFor), Valid: true})
	if err != nil {
		return TeacherPayablesPage{}, fmt.Errorf("the payout batches: %w", err)
	}
	approvers, err := q.MapleOtherAdmins(ctx, me)
	if err != nil {
		return TeacherPayablesPage{}, fmt.Errorf("the approvers: %w", err)
	}
	waiting, err := awaitingBatches(ctx, db, me, 0)
	if err != nil {
		return TeacherPayablesPage{}, err
	}
	fig := registerFigures(list, f)
	fig.EarnedUGX += year.EarnedUgx
	fig.PaidUGX += year.PaidUgx
	fig.PreviousEarnedUGX += last.EarnedUgx
	fig.PreviousPaidUGX += last.PaidUgx
	return TeacherPayablesPage{AsOf: today.Format(time.DateOnly), Figures: fig, Trend: trend(months, f, today), Batches: payoutBatches(batches), AwaitingBatches: waiting,
		Approvers: approvers, Teachers: list, MinPayoutUGX: MinTeacherPayout, ReserveRate: TeacherReserveRate, DualApprovalAboveUGX: DualApprovalPayout}, nil
}

// RecordedTeacherPayables is the register from its records alone, without anything brought forward: what the seeder
// subtracts from the sample's figures.
func RecordedTeacherPayables(ctx context.Context, db dbgen.DBTX, today time.Time) (TeacherPayablesPage, error) {
	return teacherPayablesOn(ctx, db, forwardOf{}, today, 0)
}

func (h *Handler) teacherPayables(w http.ResponseWriter, r *http.Request) {
	q := dbgen.New(h.pool)
	rows, err := q.MapleBroughtForward(r.Context(), teacherPayablesPage)
	if err != nil {
		fail(w, "teacher payables forward", err)
		return
	}
	page, err := teacherPayablesOn(r.Context(), h.pool, forwardFrom(rows), h.today(), identity.UserFrom(r.Context()).ID)
	if err != nil {
		fail(w, "teacher payables", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, page)
}

// reserveOf is the share of an earning held back.
func reserveOf(amount int64) int64 { return int64(math.Round(float64(amount) * TeacherReserveRate)) }
