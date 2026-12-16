package ledger

// The continuous audit (Edwin's audit spec, 12 Dec 2026, Tier 1; phase 27b), run each morning with the treasury
// controls. It checks the ledger's arithmetic and hash chain, entries in closed months, the BYOS and closed-loop
// fences and the controls' results, and records a run with one exception per problem not already open. An open P1
// blocker freezes teacher payouts (PayoutsFrozen) and keeps months from closing (RecordControls) until someone
// resolves it with a note.

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
)

const (
	AuditDaily = "AUTO_DAILY"

	AuditPassed   = "PASSED"
	AuditFailedP1 = "FAILED_P1_BLOCKER"
	AuditWarnings = "PASSED_WITH_WARNINGS"

	SeverityP1 = "P1_BLOCKER"
	SeverityP2 = "P2_WARNING"

	RuleTrialBalance = "LEDGER_TRIAL_BALANCE"
	RuleHashChain    = "LEDGER_HASH_CHAIN"
	RuleClosedPeriod = "LEDGER_CLOSED_PERIOD"
	RuleBYOSFence    = "BYOS_FENCE"
	RuleClosedLoop   = "CLOSED_LOOP_FENCE"

	// What happened since the last run (phase 27i).
	RuleRevenueSync     = "REVENUE_SYNC"
	RuleAppleFX         = "GATEWAY_APPLE_FX"
	RuleDuplicatePayout = "FRAUD_DUPLICATE_PAYOUT"
	RuleOffHours        = "FRAUD_OFF_HOURS_JOURNAL"
	RuleExpenseSpike    = "FRAUD_EXPENSE_SPIKE"
	RuleUnreceipted     = "FRAUD_UNRECEIPTED_VOUCHER"

	minResolutionNote, maxResolutionNote = 3, 500
)

var (
	ErrResolutionNote  = errors.New("explain how the exception was resolved")
	ErrAlreadyResolved = errors.New("the exception is already resolved")
	ErrNoException     = errors.New("no such audit exception")
)

// warningControls are the treasury controls the audit spec ranks as warnings: gateway ageing (P2) and refund abuse,
// which only ever flagged. The rest are P1 blockers.
var warningControls = map[string]bool{ControlClearing: true, ControlRefunds: true}

// AuditException is one problem a run raised.
type AuditException struct {
	ID         int64          `json:"id"`
	Rule       string         `json:"rule"`
	Severity   string         `json:"severity"`
	Variance   int64          `json:"variance"`
	Details    map[string]any `json:"details"`
	RaisedAt   time.Time      `json:"raised_at"`
	ResolvedAt *time.Time     `json:"resolved_at"`
	Note       string         `json:"note"`
}

// AuditRun is one day's audit: its status, the chain head it checked and the exceptions it newly raised.
type AuditRun struct {
	ID         int64            `json:"id"`
	Day        time.Time        `json:"day"`
	Status     string           `json:"status"`
	HeadSeq    int64            `json:"head_seq"`
	HeadHash   string           `json:"head_hash"`
	Exceptions []AuditException `json:"exceptions"`
}

// FiscalYear names Maple's July-to-June year holding day (Edwin, 12 Dec 2026): FY2026-27.
func FiscalYear(day time.Time) string {
	start := day.Year()
	if day.Month() < time.July {
		start--
	}
	return fmt.Sprintf("FY%d-%02d", start, (start+1)%100)
}

// RunDailyAudit audits the ledger on day with the day's controls already checked. only limits the ledger tests to
// entries whose keys start with it ("" for all); the hash chain is checked only for the whole ledger.
func RunDailyAudit(ctx context.Context, tx pgx.Tx, day time.Time, c Controls, only string) (AuditRun, error) {
	head, err := ChainHead(ctx, tx)
	if err != nil {
		return AuditRun{}, err
	}
	found, err := auditFindings(ctx, tx, only)
	if err != nil {
		return AuditRun{}, err
	}
	since, err := sinceFindings(ctx, tx, day, only)
	if err != nil {
		return AuditRun{}, err
	}
	found = append(found, since...)
	provisional, err := provisionalFindings(ctx, tx, day, only)
	if err != nil {
		return AuditRun{}, err
	}
	found = append(found, provisional...)
	if only == "" {
		missed, err := taxDeadlineFindings(ctx, tx, day)
		if err != nil {
			return AuditRun{}, err
		}
		found = append(found, missed...)
	}
	for _, r := range c.Results {
		if r.Passed {
			continue
		}
		severity := SeverityP1
		if warningControls[r.Name] {
			severity = SeverityP2
		}
		found = append(found, AuditException{Rule: "CONTROL_" + strings.ToUpper(r.Name), Severity: severity, Variance: r.Variance,
			Details: map[string]any{"detail": r.Detail}})
	}
	run := AuditRun{Day: day, Status: AuditPassed, HeadSeq: head.Seq, HeadHash: head.Hash, Exceptions: []AuditException{}}
	for _, f := range found {
		if f.Severity == SeverityP1 {
			run.Status = AuditFailedP1
		} else if run.Status == AuditPassed {
			run.Status = AuditWarnings
		}
	}
	err = tx.QueryRow(ctx, `INSERT INTO audit_runs (audit_tier, fiscal_year, day, status, ledger_head_seq, ledger_head_hash)
		VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`, AuditDaily, FiscalYear(day), day, run.Status, head.Seq, head.Hash).Scan(&run.ID)
	if err != nil {
		return run, fmt.Errorf("record the audit run: %w", err)
	}
	for _, f := range found {
		raised, err := raise(ctx, tx, run.ID, f)
		if err != nil {
			return run, err
		}
		if raised != nil {
			run.Exceptions = append(run.Exceptions, *raised)
		}
	}
	return run, nil
}

// raise records a finding unless the same rule already has an open exception.
func raise(ctx context.Context, tx pgx.Tx, run int64, f AuditException) (*AuditException, error) {
	if f.Details == nil {
		f.Details = map[string]any{}
	}
	err := tx.QueryRow(ctx, `INSERT INTO audit_exceptions (audit_run_id, rule_code, severity, variance_ugx, details_json)
		SELECT $1, $2, $3, $4, $5
		WHERE NOT EXISTS (SELECT 1 FROM audit_exceptions WHERE rule_code = $2 AND resolved_at IS NULL)
		RETURNING id, raised_at`, run, f.Rule, f.Severity, f.Variance, f.Details).Scan(&f.ID, &f.RaisedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("raise %s: %w", f.Rule, err)
	}
	return &f, nil
}

// auditFindings runs the ledger's own tests.
func auditFindings(ctx context.Context, tx pgx.Tx, only string) ([]AuditException, error) {
	var found []AuditException
	checks := []struct {
		rule, severity, query string
	}{
		// Debits equal credits over the whole trial balance (each entry is already held to it at commit).
		{RuleTrialBalance, SeverityP1, `SELECT COALESCE(sum(l.debit_minor) - sum(l.credit_minor), 0)::bigint, count(DISTINCT e.id)
			FROM journal_lines l JOIN journal_entries e ON e.id = l.entry_id WHERE starts_with(e.idempotency_key, $1)`},
		// Entries posted into a month after it closed.
		{RuleClosedPeriod, SeverityP1, `SELECT COALESCE(sum(l.debit_minor), 0)::bigint, count(DISTINCT e.id)
			FROM journal_entries e JOIN journal_lines l ON l.entry_id = e.id
			JOIN accounting_periods p ON p.period_start = date_trunc('month', e.entry_date)::date
			WHERE p.status = 'CLOSED' AND e.posted_at > p.changed_at AND starts_with(e.idempotency_key, $1)`},
		// A school's (BYOS) money never reaches a teacher's payable.
		{RuleBYOSFence, SeverityP1, `SELECT COALESCE(sum(l.debit_minor + l.credit_minor), 0)::bigint, count(DISTINCT e.id)
			FROM journal_entries e JOIN journal_lines l ON l.entry_id = e.id
			WHERE e.revenue_stream = 'B2B_INSTITUTIONAL' AND l.account_code = '` + TeacherPayable + `' AND starts_with(e.idempotency_key, $1)`},
		// Study Credits never pay for tutoring or live classes: no wallet debit beside 2130 or 2120.
		{RuleClosedLoop, SeverityP1, `SELECT COALESCE(sum(l.debit_minor), 0)::bigint, count(DISTINCT e.id)
			FROM journal_entries e JOIN journal_lines l ON l.entry_id = e.id
			WHERE l.account_code = '` + WalletLiability + `' AND l.debit_minor > 0 AND starts_with(e.idempotency_key, $1)
			  AND EXISTS (SELECT 1 FROM journal_lines o WHERE o.entry_id = e.id AND o.account_code IN ('` + TutoringEscrow + `', '` + TeacherPayable + `'))`},
	}
	for _, c := range checks {
		var variance, entries int64
		if err := tx.QueryRow(ctx, c.query, only).Scan(&variance, &entries); err != nil {
			return nil, fmt.Errorf("audit %s: %w", c.rule, err)
		}
		if variance != 0 || (c.rule != RuleTrialBalance && entries > 0) {
			found = append(found, AuditException{Rule: c.rule, Severity: c.severity, Variance: variance,
				Details: map[string]any{"entries": entries}})
		}
	}
	if only == "" {
		chain, err := VerifyChain(ctx, tx, 0)
		if err != nil {
			return nil, err
		}
		if chain.BrokenAt != 0 {
			found = append(found, AuditException{Rule: RuleHashChain, Severity: SeverityP1,
				Details: map[string]any{"broken_at_entry": chain.BrokenAt, "links_checked": chain.Checked}})
		}
	}
	return found, nil
}

// OpenBlockers counts the P1 exceptions nobody has resolved yet.
func OpenBlockers(ctx context.Context, tx pgx.Tx) (int, error) {
	var n int
	err := tx.QueryRow(ctx, `SELECT count(*) FROM audit_exceptions WHERE severity = $1 AND resolved_at IS NULL`, SeverityP1).Scan(&n)
	if err != nil {
		return 0, fmt.Errorf("count the open audit blockers: %w", err)
	}
	return n, nil
}

// ResolveException records how an exception was resolved, once, with a note.
func ResolveException(ctx context.Context, tx pgx.Tx, id, by int64, note string) error {
	note = strings.TrimSpace(note)
	if len(note) < minResolutionNote || len(note) > maxResolutionNote {
		return ErrResolutionNote
	}
	tag, err := tx.Exec(ctx, `UPDATE audit_exceptions SET resolved_by = $2, resolved_at = now(), resolution_note = $3
		WHERE id = $1 AND resolved_at IS NULL`, id, by, note)
	if err != nil {
		return fmt.Errorf("resolve the exception: %w", err)
	}
	if tag.RowsAffected() == 1 {
		return nil
	}
	var exists bool
	if err := tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM audit_exceptions WHERE id = $1)`, id).Scan(&exists); err != nil {
		return err
	}
	if exists {
		return ErrAlreadyResolved
	}
	return ErrNoException
}

// OpenExceptions lists every exception nobody has resolved yet, blockers first, oldest first.
func OpenExceptions(ctx context.Context, tx pgx.Tx) ([]AuditException, error) {
	rows, err := tx.Query(ctx, `SELECT id, rule_code, severity, variance_ugx, details_json, raised_at FROM audit_exceptions
		WHERE resolved_at IS NULL ORDER BY severity, raised_at, id`)
	if err != nil {
		return nil, fmt.Errorf("list the open audit exceptions: %w", err)
	}
	out, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (AuditException, error) {
		var x AuditException
		err := r.Scan(&x.ID, &x.Rule, &x.Severity, &x.Variance, &x.Details, &x.RaisedAt)
		return x, err
	})
	if err != nil {
		return nil, fmt.Errorf("read the open audit exceptions: %w", err)
	}
	return out, nil
}

// LatestRun is the most recent daily audit, or nil before the first.
func LatestRun(ctx context.Context, tx pgx.Tx) (*AuditRun, error) {
	var run AuditRun
	err := tx.QueryRow(ctx, `SELECT id, day, status, ledger_head_seq, ledger_head_hash FROM audit_runs
		WHERE audit_tier = $1 ORDER BY day DESC LIMIT 1`, AuditDaily).Scan(&run.ID, &run.Day, &run.Status, &run.HeadSeq, &run.HeadHash)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("read the latest audit run: %w", err)
	}
	run.Exceptions = []AuditException{}
	return &run, nil
}

// officeHours are Maple's business hours in EAT: from open o'clock up to close, Monday to Friday unless weekends.
type officeHours struct {
	open, close int
	weekends    bool
}

// businessHours are when an admin is expected to post a journal by hand.
var businessHours = officeHours{open: 8, close: 18}

// The fraud and anomaly thresholds of the audit spec's Tier 1.
const (
	duplicatePayoutDays = 7
	expenseSpikeFactor  = 2
	expenseSpikeMonths  = 3
	receiptFromUGX      = 500_000
)

// sinceFindings runs the tests that look only at what happened since the last run before day (the day before, if
// there was none), so a finding someone resolved isn't raised again the next morning. only limits the ledger tests
// to entries whose keys start with it.
func sinceFindings(ctx context.Context, tx pgx.Tx, day time.Time, only string) ([]AuditException, error) {
	var from time.Time
	if err := tx.QueryRow(ctx, `SELECT COALESCE(max(day), $1::date - 1) FROM audit_runs WHERE day < $1`, day).Scan(&from); err != nil {
		return nil, fmt.Errorf("the audit's window: %w", err)
	}
	h := businessHours
	ledgerArgs := []any{only, from, day}
	recordArgs := []any{from, day}
	checks := []struct {
		rule, severity, query string
		args                  []any
	}{
		// Every paid subscription is in the ledger: its entry is keyed by the gateway's reference. The design's sample
		// payments (cmd/seed-design, development only) are figures for the page, not revenue, and are left out.
		{RuleRevenueSync, SeverityP1, `SELECT COALESCE(sum(p.amount_ugx), 0)::bigint, count(*) FROM maple_payments p
			WHERE p.type = 'Subscription' AND p.status IN ('Successful', 'Refunded') AND p.gateway <> '' AND p.gateway_ref IS NOT NULL
			  AND p.gateway_ref NOT LIKE 'sbx\_sample\_%'
			  AND (p.at AT TIME ZONE 'Africa/Kampala')::date >= $1 AND (p.at AT TIME ZONE 'Africa/Kampala')::date < $2
			  AND NOT EXISTS (SELECT 1 FROM journal_entries e WHERE e.idempotency_key = 'subscription:' || p.gateway || ':' || p.gateway_ref)`, recordArgs},
		// An App Store payout's dollars at the day's rate are what reached 1040, unless 4900 took the difference.
		{RuleAppleFX, SeverityP2, `SELECT COALESCE(sum(abs(round(u.foreign_amount_minor::numeric * u.fx_rate_micros / 100000000) - u.debit_minor)), 0)::bigint,
			count(DISTINCT e.id)
			FROM journal_entries e JOIN journal_lines u ON u.entry_id = e.id AND u.account_code = '` + USDBank + `' AND u.debit_minor > 0
			WHERE e.entry_date >= $2 AND e.entry_date < $3 AND starts_with(e.idempotency_key, $1)
			  AND round(u.foreign_amount_minor::numeric * u.fx_rate_micros / 100000000) <> u.debit_minor
			  AND EXISTS (SELECT 1 FROM journal_lines a WHERE a.entry_id = e.id AND a.account_code = '` + AppleReceivable + `' AND a.credit_minor > 0)
			  AND NOT EXISTS (SELECT 1 FROM journal_lines f WHERE f.entry_id = e.id AND f.account_code = '` + RealizedFX + `')`, ledgerArgs},
		// A second payout of the same amount to one teacher within 7 days.
		{RuleDuplicatePayout, SeverityP2, fmt.Sprintf(`SELECT COALESCE(sum(l.debit_minor), 0)::bigint, count(DISTINCT e.id)
			FROM journal_entries e JOIN journal_lines l ON l.entry_id = e.id AND l.account_code = '`+TeacherPayable+`'
			  AND l.entity_type = 'teacher' AND l.debit_minor > 0
			WHERE e.source_type = 'teacher_payout' AND e.entry_date >= $2 AND e.entry_date < $3 AND starts_with(e.idempotency_key, $1)
			  AND EXISTS (SELECT 1 FROM journal_entries d JOIN journal_lines m ON m.entry_id = d.id AND m.account_code = l.account_code
			    AND m.entity_type = 'teacher' AND m.entity_id = l.entity_id AND m.debit_minor = l.debit_minor
			    WHERE d.source_type = 'teacher_payout' AND starts_with(d.idempotency_key, $1)
			      AND d.entry_date BETWEEN e.entry_date - %d AND e.entry_date AND (d.entry_date < e.entry_date OR d.id < e.id))`, duplicatePayoutDays), ledgerArgs},
		// A journal an admin posted by hand outside business hours.
		{RuleOffHours, SeverityP2, `SELECT COALESCE(sum(l.debit_minor), 0)::bigint, count(DISTINCT e.id)
			FROM journal_entries e JOIN journal_lines l ON l.entry_id = e.id
			WHERE e.posted_by IS NOT NULL AND e.entry_date >= $2 AND e.entry_date < $3 AND starts_with(e.idempotency_key, $1)
			  AND (extract(hour FROM e.posted_at AT TIME ZONE 'Africa/Kampala') NOT BETWEEN $4 AND $5 - 1
			       OR NOT $6 AND extract(isodow FROM e.posted_at AT TIME ZONE 'Africa/Kampala') > 5)`,
			append(ledgerArgs[:3:3], h.open, h.close, h.weekends)},
		// An expense over twice its category's average line in the 3 months before.
		{RuleExpenseSpike, SeverityP2, fmt.Sprintf(`SELECT COALESCE(sum(x.amount_ugx), 0)::bigint, count(*) FROM maple_expenses x
			WHERE x.recorded_on >= $1 AND x.recorded_on < $2 AND x.status <> 'rejected'
			  AND x.amount_ugx > %d * (SELECT avg(h.amount_ugx) FROM maple_expenses h WHERE h.category = x.category AND h.status <> 'rejected'
			    AND h.recorded_on >= $1::date - interval '%d months' AND h.recorded_on < $1)`, expenseSpikeFactor, expenseSpikeMonths), recordArgs},
		// A voucher paid without the receipt Maple asks for from UGX 500,000.
		{RuleUnreceipted, SeverityP2, fmt.Sprintf(`SELECT COALESCE(sum(x.amount_ugx), 0)::bigint, count(*) FROM maple_expenses x
			WHERE x.status = 'paid' AND NOT x.receipt AND x.amount_ugx >= %d
			  AND EXISTS (SELECT 1 FROM maple_expense_steps s WHERE s.expense_id = x.id AND s.action = 'paid'
			    AND (s.at AT TIME ZONE 'Africa/Kampala')::date >= $1 AND (s.at AT TIME ZONE 'Africa/Kampala')::date < $2)`, receiptFromUGX), recordArgs},
	}
	var found []AuditException
	for _, c := range checks {
		var variance, records int64
		if err := tx.QueryRow(ctx, c.query, c.args...).Scan(&variance, &records); err != nil {
			return nil, fmt.Errorf("audit %s: %w", c.rule, err)
		}
		if records > 0 {
			found = append(found, AuditException{Rule: c.rule, Severity: c.severity, Variance: variance,
				Details: map[string]any{"records": records, "from": from.Format(time.DateOnly), "to": day.Format(time.DateOnly)}})
		}
	}
	return found, nil
}
