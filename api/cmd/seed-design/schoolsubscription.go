package main

// School admin › Subscription & Billing's sample at Kampala Hill School: the published versions of Maple's school
// plans, the school's Growth contract paid to the end of its current term, its billing details, the three paid
// termly invoices, and the page's licence and usage figures brought forward for the term. The sample's school is
// "Riverside High School" with a term of 1 Sep to 10 Dec 2026; the school here keeps its own name and term, so its
// renewal is the end of that term.

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"regexp"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/schoolplan"
)

type samplePlanVersion struct {
	PlanID     string `json:"planId"`
	Version    string `json:"version"`
	Name       string `json:"name"`
	PriceUGX   int64  `json:"priceUGX"`
	Learners   int    `json:"learners"`
	Allowances struct {
		LiveSessions int `json:"liveSessions"`
		StorageGB    int `json:"storageGB"`
		StreamingGB  int `json:"streamingGB"`
	} `json:"allowances"`
	Effective string `json:"effective"`
}

type sampleSchoolInvoice struct {
	ID        string `json:"id"`
	Period    string `json:"period"`
	AmountUGX int64  `json:"amountUGX"`
	Status    string `json:"status"`
	Issued    string `json:"issued"`
}

type sampleSchoolSubscription struct {
	Contract struct {
		PlanID  string `json:"planId"`
		Version string `json:"version"`
	} `json:"contract"`
	Learners struct {
		Licensed, Archived, Duplicates, Teachers, Parents int64
	} `json:"learners"`
	Usage struct {
		LiveSessions int64 `json:"liveSessions"`
		StorageGB    int64 `json:"storageGB"`
		StreamingGB  int64 `json:"streamingGB"`
	} `json:"usage"`
	Invoices []sampleSchoolInvoice `json:"invoices"`
	Billing  struct {
		Contact, Email, Cycle, Method, TIN string
	} `json:"billing"`
}

type schoolPlanExport struct {
	PlanVersions []samplePlanVersion      `json:"planVersions"`
	Subscription sampleSchoolSubscription `json:"subscription"`
}

func schoolPlanFromExport(pages pagesExport) (schoolPlanExport, error) {
	var x schoolPlanExport
	if err := json.Unmarshal(pages.Pages["schoolAdmin"], &x); err != nil {
		return x, fmt.Errorf("the subscription sample: %w", err)
	}
	if len(x.PlanVersions) == 0 || x.Subscription.Contract.PlanID == "" {
		return x, errors.New("the export has no Subscription & Billing sample")
	}
	return x, nil
}

// Paid sample invoices were due two weeks after issue and paid one week after.
const (
	schoolInvoiceDueDays = 14
	schoolInvoicePaidIn  = 7
)

var sampleInvoiceDigits = regexp.MustCompile(`([0-9]{3})$`)

// schoolInvoice is one sample invoice as Maple numbers and stores it.
type schoolInvoice struct {
	number, period, receipt, line string
	issued, due, paidOn           time.Time
	amount                        int64
	paid                          bool
}

// schoolSampleInvoice gives a sample invoice Maple's number (INV-<issue date>-<its last three digits>), a term label
// like the school's ("Term 3 2026") and its payment.
func schoolSampleInvoice(x sampleSchoolInvoice, plan string) (schoolInvoice, error) {
	issued, err := time.Parse(time.DateOnly, x.Issued)
	if err != nil {
		return schoolInvoice{}, fmt.Errorf("the invoice %s's date: %w", x.ID, err)
	}
	m := sampleInvoiceDigits.FindStringSubmatch(x.ID)
	if m == nil || x.AmountUGX <= 0 {
		return schoolInvoice{}, fmt.Errorf("the invoice %q", x.ID)
	}
	period := strings.Replace(x.Period, ",", "", 1)
	paidOn := issued.AddDate(0, 0, schoolInvoicePaidIn)
	return schoolInvoice{
		number:  "INV-" + issued.Format("20060102") + "-" + m[1],
		period:  period,
		receipt: "RCT-" + paidOn.Format("20060102") + "-" + m[1] + "-1",
		line:    plan + ", " + period,
		issued:  issued, due: issued.AddDate(0, 0, schoolInvoiceDueDays), paidOn: paidOn,
		amount: x.AmountUGX, paid: x.Status == "Paid",
	}, nil
}

var payMethods = map[string]string{"Bank transfer": "bank_transfer", "Mobile Money": "mtn_momo", "Card": "card"}

func payMethod(label string) (string, error) {
	m, ok := payMethods[label]
	if !ok {
		return "", fmt.Errorf("the payment method %q", label)
	}
	return m, nil
}

const bytesPerMiB = 1 << 20

// schoolPlanForward is what the page brings forward for the term: the sample's figures less what the records count.
func schoolPlanForward(s sampleSchoolSubscription, rec schoolplan.Recorded) map[string]int64 {
	sample := map[string]int64{
		"licensed": s.Learners.Licensed, "archived": s.Learners.Archived, "duplicates": s.Learners.Duplicates,
		"teachers": s.Learners.Teachers, "parents": s.Learners.Parents, "live_sessions": s.Usage.LiveSessions,
		"storage_mb": s.Usage.StorageGB * 1024, "streaming_mb": s.Usage.StreamingGB * 1024,
	}
	records := map[string]int64{
		"licensed": rec.Learners.Licensed, "archived": rec.Learners.Archived, "teachers": rec.Learners.Teachers,
		"parents": rec.Learners.Parents, "live_sessions": rec.LiveSessions, "storage_mb": rec.StoredBytes / bytesPerMiB,
	}
	return broughtForward(sample, records)
}

func rosterSchoolID(ctx context.Context, tx pgx.Tx) (int64, string, error) {
	var id int64
	var name string
	err := tx.QueryRow(ctx, `SELECT id, name FROM institutions_institution WHERE name = $1 ORDER BY id LIMIT 1`, rosterSchool).Scan(&id, &name)
	if err != nil {
		return 0, "", fmt.Errorf("find %s: %w", rosterSchool, err)
	}
	return id, name, nil
}

// storeSchoolPlan publishes the sample's plan versions and gives the school its contract: the sample's plan and
// version, paid to the end of the school's current term, with the sample's billing details. It runs with the
// Subscriptions page's sample, before that page's figures are brought forward, so they still add up.
func storeSchoolPlan(ctx context.Context, tx pgx.Tx, pages pagesExport) error {
	x, err := schoolPlanFromExport(pages)
	if err != nil {
		return err
	}
	for _, v := range x.PlanVersions {
		var name string
		if err := tx.QueryRow(ctx, `SELECT name FROM access_plans WHERE id = $1 AND payer = 'school' AND per_school`, v.PlanID).Scan(&name); err != nil {
			return fmt.Errorf("the school plan %s: %w", v.PlanID, err)
		}
		if name != v.Name {
			return fmt.Errorf("the sample's %s is on sale as %s", v.Name, name)
		}
		if _, err := tx.Exec(ctx, `INSERT INTO school_plan_versions (plan_id, version, price_term_minor, learners, live_sessions, storage_gb,
				streaming_gb, effective) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
			ON CONFLICT (plan_id, version) DO UPDATE SET price_term_minor = EXCLUDED.price_term_minor, learners = EXCLUDED.learners,
				live_sessions = EXCLUDED.live_sessions, storage_gb = EXCLUDED.storage_gb, streaming_gb = EXCLUDED.streaming_gb,
				effective = EXCLUDED.effective`,
			v.PlanID, v.Version, v.PriceUGX, v.Learners, v.Allowances.LiveSessions, v.Allowances.StorageGB, v.Allowances.StreamingGB,
			v.Effective); err != nil {
			return fmt.Errorf("the plan version %s %s: %w", v.PlanID, v.Version, err)
		}
	}
	school, _, err := rosterSchoolID(ctx, tx)
	if err != nil {
		return err
	}
	s := x.Subscription
	method, err := payMethod(s.Billing.Method)
	if err != nil {
		return err
	}
	var started time.Time
	for _, i := range s.Invoices {
		d, err := time.Parse(time.DateOnly, i.Issued)
		if err != nil {
			return fmt.Errorf("the invoice %s's date: %w", i.ID, err)
		}
		if started.IsZero() || d.Before(started) {
			started = d
		}
	}
	var id int64
	err = tx.QueryRow(ctx, `INSERT INTO access_subscriptions (payer, school_id, trial_start, plan_id, plan_version, paid_until, tier, billing,
			started_on, renews_on, reference, pay_method, billing_contact, billing_email, tin)
		SELECT 'school', $1::bigint, $2, $3, $4, t.end_date, 'premium', $5, $2, t.end_date, 'SCH-' || lpad($1::bigint::text, 6, '0'), $6, $7, $8, $9
		FROM scheduling_academicterm t WHERE t.institution_id = $1::bigint AND t.is_active ORDER BY t.start_date DESC LIMIT 1
		ON CONFLICT (school_id) WHERE school_id IS NOT NULL DO UPDATE SET trial_start = EXCLUDED.trial_start, plan_id = EXCLUDED.plan_id,
			plan_version = EXCLUDED.plan_version, paid_until = EXCLUDED.paid_until, tier = EXCLUDED.tier, billing = EXCLUDED.billing,
			started_on = EXCLUDED.started_on, renews_on = EXCLUDED.renews_on, reference = EXCLUDED.reference,
			pay_method = EXCLUDED.pay_method, billing_contact = EXCLUDED.billing_contact, billing_email = EXCLUDED.billing_email,
			tin = EXCLUDED.tin, next_plan_id = NULL, next_plan_version = NULL, next_billing = NULL, failed_attempts = 0,
			cancelled_on = NULL, cancel_reason = '', updated_at = now()
		RETURNING id`,
		school, started, s.Contract.PlanID, s.Contract.Version, s.Billing.Cycle, method, s.Billing.Contact, s.Billing.Email,
		s.Billing.TIN).Scan(&id)
	if err != nil {
		return fmt.Errorf("the school's subscription: %w", err)
	}
	// An upgrade tried on the page leaves a charge for the next invoice; the sample has none.
	if _, err := tx.Exec(ctx, `DELETE FROM school_plan_charges WHERE subscription_id = $1 AND invoice_id IS NULL`, id); err != nil {
		return fmt.Errorf("clear the school's upgrade charges: %w", err)
	}
	return nil
}

// seedSchoolInvoices stores the school's sample invoices from Maple, paid by bank transfer, before the Invoices
// page's figures are brought forward so that page still adds up. One a person has worked on is left alone.
func seedSchoolInvoices(ctx context.Context, pool *pgxpool.Pool, pages pagesExport) (int, error) {
	x, err := schoolPlanFromExport(pages)
	if err != nil {
		return 0, err
	}
	plan := x.Subscription.Contract.PlanID
	for _, v := range x.PlanVersions {
		if v.PlanID == x.Subscription.Contract.PlanID {
			plan = v.Name
		}
	}
	stored := 0
	err = pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		school, name, err := rosterSchoolID(ctx, tx)
		if err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `DELETE FROM maple_invoices i WHERE i.school_id = $1 AND NOT EXISTS (
			SELECT 1 FROM maple_invoice_events e WHERE e.invoice_id = i.id AND e.by_user_id IS NOT NULL)`, school); err != nil {
			return fmt.Errorf("clear the school's invoices: %w", err)
		}
		for _, raw := range x.Subscription.Invoices {
			inv, err := schoolSampleInvoice(raw, plan)
			if err != nil {
				return err
			}
			ok, err := insertSchoolInvoice(ctx, tx, school, name, x.Subscription.Billing.Contact, inv)
			if err != nil {
				return fmt.Errorf("invoice %s: %w", inv.number, err)
			}
			if ok {
				stored++
			}
		}
		return nil
	})
	return stored, err
}

func insertSchoolInvoice(ctx context.Context, tx pgx.Tx, school int64, name, contact string, inv schoolInvoice) (bool, error) {
	var id int64
	err := tx.QueryRow(ctx, `INSERT INTO maple_invoices (number, kind, customer, place, description, contact, issued_on, due_on, school_id, period)
		VALUES ($1, 'Institution', $2, 'Kampala', $3, $4, $5, $6, $7, $8) ON CONFLICT (number) DO NOTHING RETURNING id`,
		inv.number, name, inv.line, contact, inv.issued, inv.due, school, inv.period).Scan(&id)
	if errors.Is(err, pgx.ErrNoRows) {
		return false, nil
	}
	if err != nil {
		return false, err
	}
	if _, err := tx.Exec(ctx, `INSERT INTO maple_invoice_lines (invoice_id, position, description, qty, unit_price_minor) VALUES ($1, 1, $2, 1, $3)`,
		id, inv.line, inv.amount); err != nil {
		return false, fmt.Errorf("line: %w", err)
	}
	if inv.paid {
		if _, err := tx.Exec(ctx, `INSERT INTO maple_invoice_payments (invoice_id, receipt, amount_minor, method, paid_on)
			VALUES ($1, $2, $3, 'Bank Transfer', $4)`, id, inv.receipt, inv.amount, inv.paidOn); err != nil {
			return false, fmt.Errorf("payment: %w", err)
		}
	}
	return true, nil
}

// seedSchoolPlanFigures brings the page's licence and usage figures forward for the school's current term. It runs
// last, once every record the page counts (members, live classes, staff files) is stored; it returns how many.
func seedSchoolPlanFigures(ctx context.Context, pool *pgxpool.Pool, pages pagesExport, now time.Time) (int, error) {
	x, err := schoolPlanFromExport(pages)
	if err != nil {
		return 0, err
	}
	y, m, d := now.In(eat).Date()
	today := time.Date(y, m, d, 0, 0, 0, 0, time.UTC)
	stored := 0
	err = pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		school, _, err := rosterSchoolID(ctx, tx)
		if err != nil {
			return err
		}
		rec, err := schoolplan.Records(ctx, tx, school, today)
		if err != nil {
			return err
		}
		if rec.TermID == 0 {
			return fmt.Errorf("%s has no term", rosterSchool)
		}
		if _, err := tx.Exec(ctx, `DELETE FROM school_brought_forward WHERE school_id = $1 AND page = $2`, school, schoolplan.BroughtForwardPage); err != nil {
			return fmt.Errorf("clear the subscription figures: %w", err)
		}
		for measure, amount := range schoolPlanForward(x.Subscription, rec) {
			if amount == 0 {
				continue
			}
			if _, err := tx.Exec(ctx, `INSERT INTO school_brought_forward (school_id, page, measure, term_id, amount) VALUES ($1, $2, $3, $4, $5)`,
				school, schoolplan.BroughtForwardPage, measure, rec.TermID, amount); err != nil {
				return fmt.Errorf("bring forward %s: %w", measure, err)
			}
			stored++
		}
		return nil
	})
	return stored, err
}
