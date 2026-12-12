package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"path"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/books"
)

// Teacher Payout Approvals, Disbursals & Dispute Center (commandCenter.finance): the 608 payouts waiting for
// approval with their teachers' pictures, the recent disbursements, the transfers being retried, the disputes, the
// admins who approve, and the page's figures. The records are stored; the rest of each figure is brought forward
// (maple_brought_forward, page "payouts", period "all"). The sample's now is the morning of 31 October in Kampala;
// every time keeps its distance from it, before or after the seed's now.

const (
	payoutPhotos      = "payouts/"
	sampleTimeOfDay   = "Jan 2, 03:04 PM"
	sampleDateAndTime = "Jan 2, 2006 03:04 PM"
	sampleYear        = 2026
	// sampleFirstTxn is the first of the sample's transfer numbers: its disbursements, then its retries (TXN-784532).
	sampleFirstTxn = 784529
	// sparkScale turns the sample's sparkline points (3, 4, 3.6 …) into shillings, hundreds of millions each.
	sparkScale = 100_000_000
	sparkLen   = 9
	// The Refunds tab's figures, as the design writes them: "42 refunds this month: 31 completed, 8 processing, 3
	// waiting on the bank."
	sampleRefunds, sampleRefundsCompleted, sampleRefundsProcessing, sampleRefundsWaiting = 42, 31, 8, 3
)

// samplePayoutsNow is the sample's now: after its newest payout (09:24) and before its first retry (10:00).
var samplePayoutsNow = time.Date(sampleYear, time.October, 31, 9, 30, 0, 0, eat)

type payoutRequestSeed struct {
	Reference, Teacher, School, Method, Destination, Risk string
	AmountUGX                                             int64
	SubmittedAt                                           time.Time
	Photo, PhotoKey                                       string
}

type payoutTransferSeed struct {
	Txn, Reference, Method, Destination, Status string
	AmountUGX                                   int64
	Attempts                                    int32
	At                                          time.Time
}

type payoutDisputeSeed struct {
	Reference, Issue, Status string
	At                       time.Time
}

type sampleFigure struct {
	Label  string    `json:"label"`
	Value  string    `json:"value"`
	Delta  string    `json:"delta"`
	Values []float64 `json:"values"`
}

type payoutsSeed struct {
	Requests  []payoutRequestSeed
	Transfers []payoutTransferSeed
	Disputes  []payoutDisputeSeed
	Admins    []string
	Stats     []sampleFigure
	Summary   []sampleFigure
}

type exportedPayouts struct {
	Payouts []struct {
		ID        string   `json:"id"`
		Teacher   string   `json:"teacher"`
		School    string   `json:"school"`
		Amount    int64    `json:"amount"`
		Method    string   `json:"method"`
		Risk      string   `json:"risk"`
		Submitted string   `json:"submitted"`
		Avatar    assetRef `json:"avatar"`
	} `json:"payouts"`
	Stats         []sampleFigure `json:"payoutStats"`
	Admins        []string       `json:"admins"`
	Summary       []sampleFigure `json:"summary"`
	Disbursements []struct {
		When   string `json:"when"`
		Amount int64  `json:"amount"`
		Method string `json:"method"`
		Status string `json:"status"`
		Ref    string `json:"ref"`
	} `json:"disbursements"`
	Retries []struct {
		ID       string `json:"id"`
		Amount   int64  `json:"amount"`
		Attempts int32  `json:"attempts"`
		Next     string `json:"next"`
	} `json:"retries"`
	Disputes []struct {
		ID     string `json:"id"`
		Issue  string `json:"issue"`
		Status string `json:"status"`
		Opened string `json:"opened"`
	} `json:"disputes"`
}

// sampleMoment reads one of the sample's times ("Oct 31, 09:24 AM" or "Oct 30, 2026 04:15 PM") and moves it to
// the same distance from now.
func sampleMoment(s string, now time.Time) (time.Time, error) {
	t, err := time.ParseInLocation(sampleDateAndTime, s, eat)
	if err != nil {
		short, shortErr := time.ParseInLocation(sampleTimeOfDay, s, eat)
		if shortErr != nil {
			return time.Time{}, fmt.Errorf("the sample time %q: %w", s, shortErr)
		}
		t = time.Date(sampleYear, short.Month(), short.Day(), short.Hour(), short.Minute(), 0, 0, eat)
	}
	return now.Add(t.Sub(samplePayoutsNow)), nil
}

// redated is a sample reference ("PAY-20261030-001") dated the day its record moved to.
func redated(ref string, at time.Time) (string, error) {
	parts := strings.Split(ref, "-")
	if len(parts) != 3 {
		return "", fmt.Errorf("the sample reference %q", ref)
	}
	return parts[0] + "-" + at.In(eat).Format("20060102") + "-" + parts[2], nil
}

// sampleDestination is where a sample payout goes: invented, by its method.
func sampleDestination(method string, n int) string {
	switch method {
	case "Bank Transfer":
		return fmt.Sprintf("Stanbic Bank 9030%07d", n)
	case "Stripe":
		return fmt.Sprintf("acct_maple_sample_%04d", n)
	default:
		return fmt.Sprintf("+25677%07d", n)
	}
}

func payoutRequestsOf(e exportedPayouts, now time.Time) ([]payoutRequestSeed, error) {
	out := make([]payoutRequestSeed, 0, len(e.Payouts))
	for i, p := range e.Payouts {
		at, err := sampleMoment(p.Submitted, now)
		if err != nil {
			return nil, fmt.Errorf("payout %s: %w", p.ID, err)
		}
		if p.Amount <= 0 || p.Teacher == "" {
			return nil, fmt.Errorf("payout %s has no teacher or amount", p.ID)
		}
		r := payoutRequestSeed{Reference: p.ID, Teacher: p.Teacher, School: p.School, Method: p.Method, Risk: p.Risk, AmountUGX: p.Amount,
			SubmittedAt: at, Destination: sampleDestination(p.Method, i+1), Photo: p.Avatar.Path}
		if p.Avatar.Path != "" {
			r.PhotoKey = payoutPhotos + path.Base(p.Avatar.Path)
		}
		out = append(out, r)
	}
	return out, nil
}

func payoutTransfersOf(e exportedPayouts, now time.Time) ([]payoutTransferSeed, error) {
	out := make([]payoutTransferSeed, 0, len(e.Disbursements)+len(e.Retries))
	for i, d := range e.Disbursements {
		at, err := sampleMoment(d.When, now)
		if err != nil {
			return nil, fmt.Errorf("disbursement %s: %w", d.Ref, err)
		}
		ref, err := redated(d.Ref, at)
		if err != nil {
			return nil, err
		}
		out = append(out, payoutTransferSeed{Txn: fmt.Sprintf("TXN-%06d", sampleFirstTxn+i), Reference: ref, Method: d.Method, Status: d.Status,
			Destination: sampleDestination(d.Method, 900+i), AmountUGX: d.Amount, At: at})
	}
	for i, r := range e.Retries {
		at, err := sampleMoment(r.Next, now)
		if err != nil {
			return nil, fmt.Errorf("retry %s: %w", r.ID, err)
		}
		ref, err := redated(fmt.Sprintf("PAY-00000000-%03d", 900+i), at)
		if err != nil {
			return nil, err
		}
		out = append(out, payoutTransferSeed{Txn: r.ID, Reference: ref, Method: "MoMo", Status: "Retrying", Destination: sampleDestination("MoMo", 950+i),
			AmountUGX: r.Amount, Attempts: r.Attempts, At: at})
	}
	return out, nil
}

func payoutsFromExport(pages pagesExport, now time.Time) (payoutsSeed, error) {
	now = now.Truncate(time.Minute)
	var center struct {
		Finance exportedPayouts `json:"finance"`
	}
	if err := json.Unmarshal(pages.Pages["commandCenter"], &center); err != nil {
		return payoutsSeed{}, fmt.Errorf("read the sample command centre: %w", err)
	}
	e := center.Finance
	if len(e.Payouts) == 0 {
		return payoutsSeed{}, fmt.Errorf("the sample has no payouts")
	}
	requests, err := payoutRequestsOf(e, now)
	if err != nil {
		return payoutsSeed{}, err
	}
	transfers, err := payoutTransfersOf(e, now)
	if err != nil {
		return payoutsSeed{}, err
	}
	s := payoutsSeed{Requests: requests, Transfers: transfers, Admins: e.Admins, Stats: e.Stats, Summary: e.Summary}
	for _, d := range e.Disputes {
		at, err := sampleMoment(d.Opened, now)
		if err != nil {
			return payoutsSeed{}, fmt.Errorf("dispute %s: %w", d.ID, err)
		}
		ref, err := redated(d.ID, at)
		if err != nil {
			return payoutsSeed{}, err
		}
		s.Disputes = append(s.Disputes, payoutDisputeSeed{Reference: ref, Issue: d.Issue, Status: d.Status, At: at})
	}
	return s, nil
}

func figureOf(list []sampleFigure, label string) (sampleFigure, error) {
	for _, f := range list {
		if f.Label == label {
			return f, nil
		}
	}
	return sampleFigure{}, fmt.Errorf("the sample has no %q figure", label)
}

// payoutMeasures are the tiles and summary rows whose figure and last month's the page brings forward.
var payoutMeasures = []struct{ label, measure string }{
	{"Total Teachers", "teachers"}, {"Approved Payouts", "approved"}, {"Total Payout Amount", "approved_ugx"},
	{"Pending Approvals", "pending"}, {"Retry Queue", "retrying"}, {"Disputes", "disputes"},
}

var summaryMeasures = []struct{ label, measure string }{
	{"Pending Approval", "pending_ugx"}, {"Today's Disbursals", "today_ugx"}, {"Total Approved", "approved_ugx"},
}

// payoutsForward is what the page brings forward: the sample's figures less what the stored records count.
func payoutsForward(s payoutsSeed, rec books.PayoutsPage) (map[string]int64, error) {
	r := rec.Figures
	held := map[string]int64{"teachers": r.Teachers, "approved": r.Approved, "approved_ugx": r.ApprovedUGX, "pending": r.Pending,
		"pending_ugx": r.PendingUGX, "retrying": r.Retrying, "disputes": r.Disputes, "today_ugx": r.TodayUGX}
	out := map[string]int64{"refunds": sampleRefunds, "refunds_completed": sampleRefundsCompleted,
		"refunds_processing": sampleRefundsProcessing, "refunds_waiting": sampleRefundsWaiting}
	add := func(list []sampleFigure, label, measure string) error {
		f, err := figureOf(list, label)
		if err != nil {
			return err
		}
		now, err := compactAmount(f.Value)
		if err != nil {
			return err
		}
		before, err := lastMonth(now, f.Delta, false)
		if err != nil {
			return err
		}
		out[measure], out["previous:"+measure] = now-held[measure], before
		return nil
	}
	for _, m := range payoutMeasures {
		if err := add(s.Stats, m.label, m.measure); err != nil {
			return nil, err
		}
	}
	for _, m := range summaryMeasures {
		if err := add(s.Summary, m.label, m.measure); err != nil {
			return nil, err
		}
		f, _ := figureOf(s.Summary, m.label)
		if len(f.Values) != sparkLen {
			return nil, fmt.Errorf("the %q sparkline has %d points", m.label, len(f.Values))
		}
		for i, v := range f.Values {
			ago := sparkLen - 1 - i
			point := int64(math.Round(v * sparkScale))
			if ago == 0 {
				point -= held[m.measure]
			}
			out[fmt.Sprintf("spark:%s:%02d", m.measure, ago)] = point
		}
	}
	// The Disbursement Tracking tab counts every transfer made, as many as the payouts approved.
	out["transfers"] = out["approved"] + r.Approved - r.Transfers
	return out, nil
}

// personAs is an account for a sample person in role. A sample person of another role already has the name's
// account ("Mary N." is a sample learner too), so one in a different role gets an account of their own.
func personAs(ctx context.Context, tx pgx.Tx, name, role string) (int64, error) {
	var held string
	err := tx.QueryRow(ctx, `SELECT role FROM accounts_user WHERE email = $1`, emailFor(name)).Scan(&held)
	if errors.Is(err, pgx.ErrNoRows) || (err == nil && held == role) {
		return upsertPerson(ctx, tx, name, role)
	}
	if err != nil {
		return 0, fmt.Errorf("account for %s: %w", name, err)
	}
	var id int64
	err = tx.QueryRow(ctx, `INSERT INTO accounts_user (password, is_superuser, email, full_name, country_code, role,
		  whatsapp_opt_in, is_active, is_staff, date_joined, email_verified, verified_at)
		VALUES ('!', false, $1, $2, 'UG', $3, false, true, false, now(), true, now())
		ON CONFLICT (email) DO UPDATE SET full_name = EXCLUDED.full_name
		RETURNING id`, emailFor(role+" "+name), name, role).Scan(&id)
	if err != nil {
		return 0, fmt.Errorf("%s account for %s: %w", role, name, err)
	}
	return id, nil
}

func storePayoutRequests(ctx context.Context, tx pgx.Tx, s payoutsSeed) (map[string]string, error) {
	refs := make([]string, 0, len(s.Requests))
	for _, r := range s.Requests {
		refs = append(refs, r.Reference)
	}
	if _, err := tx.Exec(ctx, `DELETE FROM command_payout_transfers WHERE request_id IN (SELECT id FROM command_payout_requests WHERE reference = ANY($1))`, refs); err != nil {
		return nil, fmt.Errorf("clear the sample payouts' transfers: %w", err)
	}
	if _, err := tx.Exec(ctx, `DELETE FROM command_payout_requests WHERE reference = ANY($1)`, refs); err != nil {
		return nil, fmt.Errorf("clear the sample payouts: %w", err)
	}
	photos := map[string]string{}
	teachers := map[string]int64{}
	for _, r := range s.Requests {
		id, ok := teachers[r.Teacher]
		if !ok {
			var err error
			if id, err = personAs(ctx, tx, r.Teacher, "teacher"); err != nil {
				return nil, err
			}
			teachers[r.Teacher] = id
		}
		if r.PhotoKey != "" {
			photos[r.PhotoKey] = r.Photo
		}
		if _, err := tx.Exec(ctx, `INSERT INTO command_payout_requests (reference, teacher_id, school, amount_ugx, method, destination, risk, photo_key, submitted_at)
			VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`, r.Reference, id, r.School, r.AmountUGX, r.Method, r.Destination, r.Risk, r.PhotoKey, r.SubmittedAt); err != nil {
			return nil, fmt.Errorf("payout %s: %w", r.Reference, err)
		}
	}
	// Teachers' own withdrawal requests take the references after the sample ones.
	if _, err := tx.Exec(ctx, `SELECT setval('command_payout_request_ref_seq', GREATEST(nextval('command_payout_request_ref_seq'),
		(SELECT max(substring(reference FROM 4)::bigint) FROM command_payout_requests)))`); err != nil {
		return nil, fmt.Errorf("payout references: %w", err)
	}
	return photos, nil
}

func storePayoutTransfers(ctx context.Context, tx pgx.Tx, s payoutsSeed) error {
	for _, t := range s.Transfers {
		if _, err := tx.Exec(ctx, `DELETE FROM command_payout_transfers WHERE txn = $1 OR reference = $2`, t.Txn, t.Reference); err != nil {
			return fmt.Errorf("clear transfer %s: %w", t.Txn, err)
		}
		var completed *time.Time
		if t.Status == "Completed" {
			completed = &t.At
		}
		if _, err := tx.Exec(ctx, `INSERT INTO command_payout_transfers (txn, reference, amount_ugx, method, destination, status, attempts, run_at, completed_at, provider_ref)
			VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, CASE WHEN $9::timestamptz IS NULL THEN '' ELSE 'sbx_po_sample_' || $1 END)`,
			t.Txn, t.Reference, t.AmountUGX, t.Method, t.Destination, t.Status, t.Attempts, t.At, completed); err != nil {
			return fmt.Errorf("transfer %s: %w", t.Txn, err)
		}
	}
	for _, d := range s.Disputes {
		if _, err := tx.Exec(ctx, `DELETE FROM command_payout_disputes WHERE reference = $1`, d.Reference); err != nil {
			return fmt.Errorf("clear dispute %s: %w", d.Reference, err)
		}
		if _, err := tx.Exec(ctx, `INSERT INTO command_payout_disputes (reference, issue, status, opened_at, updated_at) VALUES ($1, $2, $3, $4, $4)`,
			d.Reference, d.Issue, d.Status, d.At); err != nil {
			return fmt.Errorf("dispute %s: %w", d.Reference, err)
		}
	}
	return nil
}

func seedPayouts(ctx context.Context, pool *pgxpool.Pool, pages pagesExport, appRoot string, now time.Time) (int, error) {
	s, err := payoutsFromExport(pages, now)
	if err != nil {
		return 0, err
	}
	err = pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		photos, err := storePayoutRequests(ctx, tx, s)
		if err != nil {
			return err
		}
		if err := storeSiteAssets(ctx, tx, appRoot, photos); err != nil {
			return err
		}
		if err := storePayoutTransfers(ctx, tx, s); err != nil {
			return err
		}
		// The design's admins approve payouts; they can't sign in (an unusable password).
		var verifier int64
		for _, a := range s.Admins {
			id, err := personAs(ctx, tx, a, "admin")
			if err != nil {
				return err
			}
			if verifier == 0 {
				verifier = id
			}
		}
		if err := verifySampleTaxProfiles(ctx, tx, verifier); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `DELETE FROM maple_brought_forward WHERE page = 'payouts'`); err != nil {
			return fmt.Errorf("clear the payouts figures: %w", err)
		}
		rec, err := books.RecordedPayouts(ctx, tx, now)
		if err != nil {
			return fmt.Errorf("count the payouts: %w", err)
		}
		forward, err := payoutsForward(s, rec)
		if err != nil {
			return err
		}
		for measure, amount := range forward {
			if _, err := tx.Exec(ctx, `INSERT INTO maple_brought_forward (page, measure, period, amount) VALUES ('payouts', $1, 'all', $2)`, measure, amount); err != nil {
				return fmt.Errorf("bring forward %s: %w", measure, err)
			}
		}
		return nil
	})
	return len(s.Requests), err
}

// verifySampleTaxProfiles gives each sample payout's teacher a verified resident tax profile with a made-up TIN, so
// the development payout run can pay them (phase 27d: no payout without one). A profile already there is kept.
func verifySampleTaxProfiles(ctx context.Context, tx pgx.Tx, verifier int64) error {
	if verifier == 0 {
		return nil
	}
	_, err := tx.Exec(ctx, `INSERT INTO teacher_tax_profiles (teacher_id, classification, tin, wht_rate_bp, verified_by, verified_at)
		SELECT DISTINCT teacher_id, 'RESIDENT_INDIVIDUAL', '1' || lpad(teacher_id::text, 9, '0'), 600, $1::bigint, now()
		FROM command_payout_requests WHERE teacher_id <> $1
		ON CONFLICT (teacher_id) DO NOTHING`, verifier)
	if err != nil {
		return fmt.Errorf("verify the sample teachers' tax profiles: %w", err)
	}
	return nil
}
