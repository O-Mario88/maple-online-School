package main

// The Financial Integrations page's sample (mobile/src/mock/command-center/pf-ops.ts) as records: Maple's six
// connections, the provider deliveries behind each one's count today, today's imports and thirty days of webhook
// health, the five exceptions and the sync log. The mockup is "as at 31 October 2026"; its times are kept on the day
// it is seeded and its dates the same distance from that day. The sample credentials are demonstration keys, so only
// their masked hints are stored. Seeding again replaces the sample's own rows and leaves the rest.

import (
	"context"
	"fmt"
	"math"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

const (
	integrationsForwardPage = "integrations"
	syncedThisYearSample    = 2_486_320
	// syncsRiseOnLastYear is the design's change on the Sync Transactions (YTD) tile.
	syncsRiseOnLastYear = 0.186
)

// mockupDay is the day the Integrations sample shows.
var mockupDay = time.Date(2026, time.October, 31, 0, 0, 0, 0, time.UTC)

type integrationSample struct {
	code, name, kind, hint, rotated, lastSync string
}

func sampleIntegrations() []integrationSample {
	return []integrationSample{
		{"INT-01", "Stanbic Bank (UG)", "Bank Feed", "sbg_demo_••••••••2201", "2026-09-12", "10:42"},
		{"INT-02", "MTN MoMo", "Payment Gateway", "mtn_demo_••••••••7784", "2026-06-28", "10:40"},
		{"INT-03", "Airtel Money", "Payment Gateway", "atl_demo_••••••••4410", "2026-08-30", "10:38"},
		{"INT-04", "M-Pesa", "Payment Gateway", "mps_demo_••••••••3091", "2026-10-02", "10:37"},
		{"INT-05", "Stripe (Cards)", "Payment Gateway", "sk_demo_••••••••5520", "2026-09-20", "10:39"},
		{"INT-06", "QuickBooks Online", "Accounting Export", "qbo_demo_••••••••1188", "2026-07-15", "10:30"},
	}
}

// webhookSample is one event's thirty days: its source, response time, failures in every 10,000 deliveries (its
// success rate), how many 10,000s it carried, and what of today's it imported and warned on.
type webhookSample struct {
	event, source             string
	ms, failuresPer10k, scale int64
	today, warnings           int64
}

func sampleWebhooks() []webhookSample {
	return []webhookSample{
		{"payment.succeeded", "Stripe (Cards)", 212, 1, 13, 2_418, 0},
		{"payment.failed", "Stripe (Cards)", 240, 2, 12, 0, 0},
		{"refund.created", "Stripe (Cards)", 268, 1, 12, 0, 0},
		{"payout.paid", "Stanbic Bank (UG)", 301, 3, 12, 0, 0},
		{"subscription.renewed", "Stripe (Cards)", 255, 1, 12, 0, 0},
		{"subscription.cancelled", "Stripe (Cards)", 290, 4, 12, 0, 0},
		{"invoice.paid", "Stripe (Cards)", 277, 2, 12, 0, 0},
		{"bank.statement.ready", "Stanbic Bank (UG)", 344, 5, 13, 3_420, 78},
		{"momo.collection", "MTN MoMo", 318, 3, 12, 14_860, 300},
		{"airtel.collection", "Airtel Money", 309, 4, 12, 9_204, 200},
		{"mpesa.c2b", "M-Pesa", 296, 2, 12, 6_112, 120},
		{"qbo.export.done", "QuickBooks Online", 298, 1, 12, 0, 0},
	}
}

type trafficRow struct {
	day                    time.Time
	source, event, outcome string
	deliveries, totalMs    int64
}

// sampleIntegrationTraffic is the deliveries: each event's failures and today's imports on the day, the rest of its
// thirty days the day before.
func sampleIntegrationTraffic(day time.Time) []trafficRow {
	yesterday := day.AddDate(0, 0, -1)
	var rows []trafficRow
	add := func(d time.Time, w webhookSample, outcome string, n int64) {
		if n > 0 {
			rows = append(rows, trafficRow{d, w.source, w.event, outcome, n, n * w.ms})
		}
	}
	for _, w := range sampleWebhooks() {
		all, failed := w.scale*10_000, w.scale*w.failuresPer10k
		add(day, w, "ok", w.today-w.warnings)
		add(day, w, "warning", w.warnings)
		add(day, w, "failed", failed)
		add(yesterday, w, "ok", all-failed-w.today)
	}
	return rows
}

// syncedBroughtForward is the year's syncs from before the records: the mockup's figure less what the rows hold
// for the seed day's year.
func syncedBroughtForward(rows []trafficRow, day time.Time) int64 {
	n := int64(syncedThisYearSample)
	for _, r := range rows {
		if r.outcome != "failed" && r.day.Year() == day.Year() {
			n -= r.deliveries
		}
	}
	return n
}

// syncedLastYearBroughtForward is last year's syncs to the same day from before the records, chosen so the
// year's syncs give the design's rise, less what the rows hold for that stretch of last year.
func syncedLastYearBroughtForward(rows []trafficRow, day time.Time) int64 {
	n := int64(math.Round(syncedThisYearSample / (1 + syncsRiseOnLastYear)))
	sameDay := day.AddDate(-1, 0, 0)
	for _, r := range rows {
		if r.outcome != "failed" && r.day.Year() == sameDay.Year() && !r.day.After(sameDay) {
			n -= r.deliveries
		}
	}
	return n
}

// shifted is a mockup date moved as far from the seed day as it was from 31 October.
func shifted(day time.Time, date string) string {
	d, err := time.Parse(time.DateOnly, date)
	if err != nil {
		return day.Format(time.DateOnly)
	}
	return day.Add(d.Sub(mockupDay)).Format(time.DateOnly)
}

type exceptionSample struct {
	code, at, source, issue, status string
	attempts                        int
	log                             []string
}

func sampleExceptions() []exceptionSample {
	return []exceptionSample{
		{"EX-014", "08:34", "QuickBooks", "Export failed (API timeout)", "Open", 3, nil},
		{"EX-015", "08:57", "Stripe", "Currency conversion mismatch", "Open", 1, nil},
		{"EX-016", "09:18", "Airtel Money", "Missing reference ID", "In Progress", 2, []string{"09:30 Grace Nankya started review"}},
		{"EX-017", "09:41", "Stanbic Bank", "Unmatched amount (UGX 420,000)", "Open", 1, nil},
		{"EX-018", "09:52", "MTN MoMo", "Duplicate transaction (Ref: MM-784532)", "Open", 1, nil},
	}
}

type syncSample struct {
	at, integration, activity string
	records                   *int64
}

func sampleSyncLog() []syncSample {
	n := func(v int64) *int64 { return &v }
	return []syncSample{
		{"10:30", "QuickBooks Online", "GL export (daily) completed", nil},
		{"10:37", "M-Pesa", "Payment transactions imported", n(6_112)},
		{"10:38", "Airtel Money", "Payment transactions imported", n(9_204)},
		{"10:40", "MTN MoMo", "Payment transactions imported", n(14_860)},
		{"10:42", "Stanbic Bank (UG)", "Bank transactions imported", n(3_420)},
	}
}

// at is a clock time on the seed day in East Africa Time.
func at(day time.Time, clock string) time.Time {
	t, _ := time.Parse("15:04", clock)
	return time.Date(day.Year(), day.Month(), day.Day(), t.Hour(), t.Minute(), 0, 0, eat)
}

func seedIntegrations(ctx context.Context, pool *pgxpool.Pool, adminEmail string, now time.Time) (int, error) {
	local := now.In(eat)
	day := time.Date(local.Year(), local.Month(), local.Day(), 0, 0, 0, 0, time.UTC)
	list := sampleIntegrations()
	err := pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		var admin int64
		if err := tx.QueryRow(ctx, `SELECT id FROM accounts_user WHERE email = $1`, adminEmail).Scan(&admin); err != nil {
			return fmt.Errorf("the design admin %s: %w", adminEmail, err)
		}
		for _, i := range list {
			if _, err := tx.Exec(ctx, `INSERT INTO maple_integrations (code, name, kind, status, secret_hint, last_rotated, last_sync_at, created_by)
				VALUES ($1, $2, $3, 'Connected', $4, $5, $6, $7)
				ON CONFLICT (name) DO UPDATE SET code = EXCLUDED.code, kind = EXCLUDED.kind, status = 'Connected', secret_cipher = NULL,
					secret_hint = EXCLUDED.secret_hint, last_rotated = EXCLUDED.last_rotated, last_sync_at = EXCLUDED.last_sync_at`,
				i.code, i.name, i.kind, i.hint, shifted(day, i.rotated), at(day, i.lastSync), admin); err != nil {
				return fmt.Errorf("%s: %w", i.name, err)
			}
		}
		if err := seedTraffic(ctx, tx, day); err != nil {
			return err
		}
		if err := seedExceptionsAndSyncs(ctx, tx, day); err != nil {
			return err
		}
		_, err := tx.Exec(ctx, `SELECT setval('maple_integration_number', GREATEST((SELECT last_value FROM maple_integration_number), 6)),
			setval('maple_integration_exception_number', GREATEST((SELECT last_value FROM maple_integration_exception_number), 18))`)
		return err
	})
	return len(list), err
}

func seedTraffic(ctx context.Context, tx pgx.Tx, day time.Time) error {
	for _, w := range sampleWebhooks() {
		if _, err := tx.Exec(ctx, `DELETE FROM maple_integration_traffic WHERE source = $1 AND event = $2`, w.source, w.event); err != nil {
			return err
		}
	}
	rows := sampleIntegrationTraffic(day)
	for _, r := range rows {
		if _, err := tx.Exec(ctx, `INSERT INTO maple_integration_traffic (day, source, event, outcome, deliveries, total_ms) VALUES ($1, $2, $3, $4, $5, $6)`,
			r.day, r.source, r.event, r.outcome, r.deliveries, r.totalMs); err != nil {
			return err
		}
	}
	if _, err := tx.Exec(ctx, `DELETE FROM maple_brought_forward WHERE page = $1`, integrationsForwardPage); err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, `INSERT INTO maple_brought_forward (page, measure, period, amount) VALUES ($1, 'synced', $2, $3)`,
		integrationsForwardPage, day.Format("2006"), syncedBroughtForward(rows, day)); err != nil {
		return err
	}
	_, err := tx.Exec(ctx, `INSERT INTO maple_brought_forward (page, measure, period, amount) VALUES ($1, 'synced_to_date', $2, $3)`,
		integrationsForwardPage, day.AddDate(-1, 0, 0).Format("2006"), syncedLastYearBroughtForward(rows, day))
	return err
}

func seedExceptionsAndSyncs(ctx context.Context, tx pgx.Tx, day time.Time) error {
	for _, e := range sampleExceptions() {
		log := e.log
		if log == nil {
			log = []string{}
		}
		if _, err := tx.Exec(ctx, `INSERT INTO maple_integration_exceptions (code, raised_at, source, issue, status, attempts, log) VALUES ($1, $2, $3, $4, $5, $6, $7)
			ON CONFLICT (code) DO UPDATE SET raised_at = EXCLUDED.raised_at, source = EXCLUDED.source, issue = EXCLUDED.issue,
				status = EXCLUDED.status, attempts = EXCLUDED.attempts, log = EXCLUDED.log`,
			e.code, at(day, e.at), e.source, e.issue, e.status, e.attempts, log); err != nil {
			return fmt.Errorf("%s: %w", e.code, err)
		}
	}
	for _, s := range sampleSyncLog() {
		if _, err := tx.Exec(ctx, `DELETE FROM maple_integration_syncs WHERE integration = $1 AND activity = $2 AND records IS NOT DISTINCT FROM $3`,
			s.integration, s.activity, s.records); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `INSERT INTO maple_integration_syncs (at, integration, activity, records) VALUES ($1, $2, $3, $4)`,
			at(day, s.at), s.integration, s.activity, s.records); err != nil {
			return err
		}
	}
	return nil
}
