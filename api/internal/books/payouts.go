package books

// Maple Command › Finance › Teacher Payout Approvals, Disbursals & Dispute Center
// (GET /api/v1/command/payouts/): teachers' payouts waiting for Maple's admins, the transfers sent or waiting for
// their run, the failed ones being retried, and the disputes about payouts. Its figures add what the platform counted
// before these records (maple_brought_forward, page "payouts", period "all") to what the records hold. Amounts are
// whole shillings.

import (
	"context"
	"fmt"
	"net/http"
	"time"

	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

const (
	payoutsPath = "/api/v1/command/payouts/"
	payoutsPage = "payouts"
	// DualPayoutLimit: a payout of this much or more, or a high-risk one, needs two different admins.
	DualPayoutLimit = 2_000_000
	// MaxPayoutAttempts is how many times a transfer is tried before a person takes it over.
	MaxPayoutAttempts = 3
	// payoutRetryBaseMinutes is the wait before a failed transfer's second try; each later try waits twice as long.
	payoutRetryBaseMinutes = 15
	// payoutRunHour is when, in Kampala, the day's disbursement run sends the approved payouts.
	payoutRunHour = 18
	// recentTransfersShown is how many of the newest transfers the page shows.
	recentTransfersShown = 3
	// resolvedDisputesShownFor is how long a resolved dispute stays on the page.
	resolvedDisputesShownFor = 7 * 24 * time.Hour
	// sparkPoints is how many points each summary sparkline has.
	sparkPoints   = 9
	riskHigh      = "High"
	payoutPending = "Pending"
	payoutWaiting = "Awaiting 2nd"
)

// QueuedPayout is a payout waiting for approval or approved and waiting for the next run.
type QueuedPayout struct {
	Reference   string    `json:"reference"`
	Teacher     string    `json:"teacher"`
	School      string    `json:"school"`
	AmountUGX   int64     `json:"amount_ugx"`
	Method      string    `json:"method"`
	Risk        string    `json:"risk"`
	Status      string    `json:"status"`
	SubmittedAt time.Time `json:"submitted_at"`
	PhotoURL    string    `json:"photo_url"`
	Approvals   []string  `json:"approvals"`
}

// PayoutTransfer is money sent, or waiting for its run.
type PayoutTransfer struct {
	Reference string    `json:"reference"`
	AmountUGX int64     `json:"amount_ugx"`
	Method    string    `json:"method"`
	Status    string    `json:"status"`
	At        time.Time `json:"at"`
}

// PayoutRetry is a failed transfer: when it is tried next, or that a person has taken it over.
type PayoutRetry struct {
	Txn       string    `json:"txn"`
	AmountUGX int64     `json:"amount_ugx"`
	Attempts  int32     `json:"attempts"`
	Status    string    `json:"status"`
	NextAt    time.Time `json:"next_at"`
}

type PayoutDispute struct {
	Reference string    `json:"reference"`
	Issue     string    `json:"issue"`
	Status    string    `json:"status"`
	OpenedAt  time.Time `json:"opened_at"`
}

// PayoutFigures are the page's figures, each with last month's where the page compares them.
type PayoutFigures struct {
	Teachers            int64 `json:"teachers"`
	PreviousTeachers    int64 `json:"previous_teachers"`
	Approved            int64 `json:"approved"`
	PreviousApproved    int64 `json:"previous_approved"`
	ApprovedUGX         int64 `json:"approved_ugx"`
	PreviousApprovedUGX int64 `json:"previous_approved_ugx"`
	Pending             int64 `json:"pending"`
	PreviousPending     int64 `json:"previous_pending"`
	PendingUGX          int64 `json:"pending_ugx"`
	PreviousPendingUGX  int64 `json:"previous_pending_ugx"`
	Retrying            int64 `json:"retrying"`
	PreviousRetrying    int64 `json:"previous_retrying"`
	Disputes            int64 `json:"disputes"`
	PreviousDisputes    int64 `json:"previous_disputes"`
	TodayUGX            int64 `json:"today_ugx"`
	PreviousTodayUGX    int64 `json:"previous_today_ugx"`
	Transfers           int64 `json:"transfers"`
	Refunds             int64 `json:"refunds"`
	RefundsCompleted    int64 `json:"refunds_completed"`
	RefundsProcessing   int64 `json:"refunds_processing"`
	RefundsWaiting      int64 `json:"refunds_waiting"`
}

// PayoutSparks are the summary's recent history, oldest first; the last point is now.
type PayoutSparks struct {
	Approved []int64 `json:"approved"`
	Pending  []int64 `json:"pending"`
	Today    []int64 `json:"today"`
}

type PayoutsPage struct {
	AsOf          string           `json:"as_of"`
	Figures       PayoutFigures    `json:"figures"`
	Sparks        PayoutSparks     `json:"sparks"`
	Queue         []QueuedPayout   `json:"queue"`
	Disbursements []PayoutTransfer `json:"disbursements"`
	Retries       []PayoutRetry    `json:"retries"`
	Disputes      []PayoutDispute  `json:"disputes"`
	Me            string           `json:"me"`
	Admins        []string         `json:"admins"`
	DualLimitUGX  int64            `json:"dual_limit_ugx"`
	MaxAttempts   int              `json:"max_attempts"`
}

// needsTwoAdmins says whether a payout needs a second, different admin.
func needsTwoAdmins(amount int64, risk string) bool {
	return amount >= DualPayoutLimit || risk == riskHigh
}

func queuedOf(p dbgen.PayoutQueueRow) QueuedPayout {
	photo := ""
	if p.PhotoKey != "" {
		photo = assetsPath + p.PhotoKey
	}
	approvals := p.Approvals
	if approvals == nil {
		approvals = []string{}
	}
	return QueuedPayout{Reference: p.Reference, Teacher: p.Teacher, School: p.School, AmountUGX: p.AmountUgx, Method: p.Method, Risk: p.Risk,
		Status: p.Status, SubmittedAt: p.SubmittedAt.Time, PhotoURL: photo, Approvals: approvals}
}

// sparks are the summary's history brought forward (spark:<measure>:NN, NN points before now), with now's point
// moved by what the records add.
func sparks(f forwardOf, measure string, records int64) []int64 {
	out := make([]int64, sparkPoints)
	for i := range sparkPoints {
		out[i] = f.get(fmt.Sprintf("spark:%s:%02d", measure, sparkPoints-1-i), allPeriods)
	}
	out[sparkPoints-1] += records
	return out
}

func payoutFigures(rec dbgen.PayoutRecordsRow, pending int64, f forwardOf) PayoutFigures {
	all := func(m string) int64 { return f.get(m, allPeriods) }
	return PayoutFigures{
		Teachers: all("teachers") + rec.Teachers, PreviousTeachers: all("previous:teachers"),
		Approved: all("approved") + rec.Approved, PreviousApproved: all("previous:approved"),
		ApprovedUGX: all("approved_ugx") + rec.ApprovedUgx, PreviousApprovedUGX: all("previous:approved_ugx"),
		Pending: all("pending") + pending, PreviousPending: all("previous:pending"),
		PendingUGX: all("pending_ugx") + rec.PendingUgx, PreviousPendingUGX: all("previous:pending_ugx"),
		Retrying: all("retrying") + rec.Retrying, PreviousRetrying: all("previous:retrying"),
		Disputes: all("disputes") + rec.Disputes, PreviousDisputes: all("previous:disputes"),
		TodayUGX: all("today_ugx") + rec.TodayUgx, PreviousTodayUGX: all("previous:today_ugx"),
		Transfers: all("transfers") + rec.Transfers,
		Refunds:   all("refunds"), RefundsCompleted: all("refunds_completed"), RefundsProcessing: all("refunds_processing"), RefundsWaiting: all("refunds_waiting"),
	}
}

// payoutsOn is the page as it stands now, for the admin me (0 for none).
func payoutsOn(ctx context.Context, q *dbgen.Queries, f forwardOf, now time.Time, me int64) (PayoutsPage, error) {
	rows, err := q.PayoutQueue(ctx)
	if err != nil {
		return PayoutsPage{}, fmt.Errorf("the queue: %w", err)
	}
	queue := make([]QueuedPayout, 0, len(rows))
	var pending int64
	for _, p := range rows {
		queue = append(queue, queuedOf(p))
		if p.Status == payoutPending || p.Status == payoutWaiting {
			pending++
		}
	}
	y, m, d := now.In(eat).Date()
	dayStart := time.Date(y, m, d, 0, 0, 0, 0, eat)
	rec, err := q.PayoutRecords(ctx, dbgen.PayoutRecordsParams{DayStart: stamp(dayStart), DayEnd: stamp(dayStart.AddDate(0, 0, 1))})
	if err != nil {
		return PayoutsPage{}, fmt.Errorf("the records: %w", err)
	}
	sent, err := q.RecentPayoutTransfers(ctx, recentTransfersShown)
	if err != nil {
		return PayoutsPage{}, fmt.Errorf("the transfers: %w", err)
	}
	failed, err := q.PayoutRetryQueue(ctx)
	if err != nil {
		return PayoutsPage{}, fmt.Errorf("the retry queue: %w", err)
	}
	disputes, err := q.PayoutDisputeList(ctx, stamp(now.Add(-resolvedDisputesShownFor)))
	if err != nil {
		return PayoutsPage{}, fmt.Errorf("the disputes: %w", err)
	}
	admins, err := q.MapleAdminNames(ctx, me)
	if err != nil {
		return PayoutsPage{}, fmt.Errorf("the admins: %w", err)
	}
	page := PayoutsPage{AsOf: now.In(eat).Format(time.DateOnly), Figures: payoutFigures(rec, pending, f), Queue: queue,
		Sparks:        PayoutSparks{Approved: sparks(f, "approved_ugx", rec.ApprovedUgx), Pending: sparks(f, "pending_ugx", rec.PendingUgx), Today: sparks(f, "today_ugx", rec.TodayUgx)},
		Disbursements: make([]PayoutTransfer, 0, len(sent)), Retries: make([]PayoutRetry, 0, len(failed)), Disputes: make([]PayoutDispute, 0, len(disputes)),
		Admins: admins, DualLimitUGX: DualPayoutLimit, MaxAttempts: MaxPayoutAttempts}
	for _, t := range sent {
		page.Disbursements = append(page.Disbursements, PayoutTransfer{Reference: t.Reference, AmountUGX: t.AmountUgx, Method: t.Method, Status: t.Status, At: t.At.Time})
	}
	for _, t := range failed {
		page.Retries = append(page.Retries, PayoutRetry{Txn: t.Txn, AmountUGX: t.AmountUgx, Attempts: t.Attempts, Status: t.Status, NextAt: t.RunAt.Time})
	}
	for _, d := range disputes {
		page.Disputes = append(page.Disputes, PayoutDispute{Reference: d.Reference, Issue: d.Issue, Status: d.Status, OpenedAt: d.OpenedAt.Time})
	}
	if me != 0 && len(admins) > 0 {
		page.Me = admins[0]
	}
	return page, nil
}

func stamp(t time.Time) pgtype.Timestamptz { return pgtype.Timestamptz{Time: t, Valid: true} }

// RecordedPayouts is the page from its records alone, without anything brought forward: what the seeder subtracts
// from the sample's figures.
func RecordedPayouts(ctx context.Context, db dbgen.DBTX, now time.Time) (PayoutsPage, error) {
	return payoutsOn(ctx, dbgen.New(db), forwardOf{}, now, 0)
}

func (h *Handler) payouts(w http.ResponseWriter, r *http.Request) {
	q := dbgen.New(h.pool)
	rows, err := q.MapleBroughtForward(r.Context(), payoutsPage)
	if err != nil {
		fail(w, "payouts forward", err)
		return
	}
	page, err := payoutsOn(r.Context(), q, forwardFrom(rows), h.now(), identity.UserFrom(r.Context()).ID)
	if err != nil {
		fail(w, "payouts", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, page)
}
