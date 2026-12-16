package ledger

import (
	"context"
	"encoding/json"
	"fmt"
	"slices"
	"time"

	"github.com/jackc/pgx/v5"
)

// The daily tax alert ladder (Edwin's tax alerts spec, sections 3 and 5; phase 28b). At 07:30 EAT every obligation
// not yet verified, from 30 days before its deadline and for as long as it is overdue, alerts the roles its days left
// call for; on the due day and after it is P1 and alerts again at 16:00. Nothing dismisses or snoozes an alert: it
// stops only when a second admin verifies the obligation. Each alert is logged once per obligation, day and slot, so
// a retried run never sends twice.

const (
	LevelInfoPrep  = "INFO_PREP"
	LevelActionDue = "ACTION_DUE"
	LevelUrgent    = "URGENT_ESCALATION"
	LevelP1        = "P1_CRITICAL"

	SlotMorning   = "MORNING_0730"
	SlotAfternoon = "AFTERNOON_1600"

	ChannelInApp    = "in_app"
	ChannelEmail    = "email"
	ChannelSMS      = "sms"
	ChannelWhatsApp = "whatsapp"
	ChannelSlack    = "slack"

	actionDueDays   = 14
	urgentDays      = 5
	morningMinutes  = 7*60 + 30
	afternoonMinute = 16 * 60

	// RuleTaxDeadline is an obligation past its effective deadline and not yet verified: a P1 that freezes payouts.
	RuleTaxDeadline = "TAX_DEADLINE_MISSED"
)

// TaxAlertLevel is the level for the days left to the effective deadline (0 is the due day; below 0, overdue).
func TaxAlertLevel(days int) string {
	switch {
	case days <= 0:
		return LevelP1
	case days <= urgentDays:
		return LevelUrgent
	case days <= actionDueDays:
		return LevelActionDue
	}
	return LevelInfoPrep
}

// levelRoles are the roles each level adds to the obligation's own.
var levelRoles = map[string][]string{
	LevelInfoPrep:  {RoleAccountant, RoleTaxOfficer},
	LevelActionDue: {RoleAccountant, RoleFinanceManager},
	LevelUrgent:    {RoleAccountant, RoleFinanceManager, RoleCFO},
	LevelP1:        {RoleAccountant, RoleFinanceManager, RoleCFO, RoleCEO},
}

// AlertRoles are the obligation's roles with the level's.
func AlertRoles(level string, own []string) []string {
	out := slices.Clone(own)
	for _, r := range levelRoles[level] {
		if !slices.Contains(out, r) {
			out = append(out, r)
		}
	}
	return out
}

// AlertChannels are the channels the level calls for. Only the app and email are delivered until SMS, WhatsApp and
// Slack providers are chosen at deployment; the log records what was delivered.
func AlertChannels(level string) []string {
	return map[string][]string{
		LevelInfoPrep:  {ChannelInApp, ChannelEmail},
		LevelActionDue: {ChannelInApp, ChannelEmail, ChannelWhatsApp},
		LevelUrgent:    {ChannelInApp, ChannelEmail, ChannelSMS, ChannelWhatsApp},
		LevelP1:        {ChannelInApp, ChannelEmail, ChannelSMS, ChannelWhatsApp, ChannelSlack},
	}[level]
}

// DeliveredChannels are the channels Maple delivers today.
var DeliveredChannels = []string{ChannelInApp, ChannelEmail}

// TaxAlertSlots answers now's day in EAT and the slots due by now: the morning from 07:30, the afternoon from 16:00.
func TaxAlertSlots(now time.Time) (time.Time, []string) {
	eat := now.In(kampala)
	day := time.Date(eat.Year(), eat.Month(), eat.Day(), 0, 0, 0, 0, time.UTC)
	minute := eat.Hour()*60 + eat.Minute()
	var slots []string
	if minute >= morningMinutes {
		slots = append(slots, SlotMorning)
	}
	if minute >= afternoonMinute {
		slots = append(slots, SlotAfternoon)
	}
	return day, slots
}

// Recipient is one person an alert goes to, for a role.
type Recipient struct {
	UserID int64  `json:"user_id"`
	Email  string `json:"email"`
	Role   string `json:"role"`
	Backup bool   `json:"backup"`
}

// TaxAlert is one alert logged for sending.
type TaxAlert struct {
	ObligationID  int64       `json:"obligation_id"`
	Type          string      `json:"obligation_type"`
	Period        string      `json:"period"`
	EffectiveDue  time.Time   `json:"effective_due"`
	Slot          string      `json:"slot"`
	Level         string      `json:"level"`
	DaysRemaining int         `json:"days_remaining"`
	Status        string      `json:"status"`
	LiabilityUGX  int64       `json:"liability_ugx"`
	UnpaidUGX     int64       `json:"unpaid_ugx"`
	ReserveGapUGX int64       `json:"reserve_gap_ugx"`
	Recipients    []Recipient `json:"recipients"`
	Channels      []string    `json:"channels"`
}

// recipientsFor are the active holders (backups too) of roles; with nobody in any of them, every active admin, so an
// empty role never silences an alert.
func recipientsFor(ctx context.Context, tx pgx.Tx, roles []string) ([]Recipient, error) {
	rows, err := tx.Query(ctx, `SELECT u.id, u.email, m.role, m.backup FROM compliance_role_members m JOIN accounts_user u ON u.id = m.user_id
		WHERE m.active AND u.is_active AND m.role = ANY($1) ORDER BY m.role, m.backup, u.id`, roles)
	if err != nil {
		return nil, fmt.Errorf("the role holders: %w", err)
	}
	out, err := pgx.CollectRows(rows, pgx.RowToStructByPos[Recipient])
	if err != nil || len(out) > 0 {
		return out, err
	}
	rows, err = tx.Query(ctx, `SELECT id, email, 'ADMIN', false FROM accounts_user WHERE role = 'admin' AND is_active ORDER BY id`)
	if err != nil {
		return nil, fmt.Errorf("the admins: %w", err)
	}
	return pgx.CollectRows(rows, pgx.RowToStructByPos[Recipient])
}

// DueTaxAlerts brings the obligations up to date and logs the alerts due by now that haven't gone yet, answering them
// for sending. The reserve gap is what the open obligations still owe beyond the tax reserve bank (1008).
func DueTaxAlerts(ctx context.Context, tx pgx.Tx, now time.Time) ([]TaxAlert, error) {
	day, slots := TaxAlertSlots(now)
	if len(slots) == 0 {
		return nil, nil
	}
	if _, err := ScheduleObligations(ctx, tx, day); err != nil {
		return nil, err
	}
	if err := RefreshObligations(ctx, tx, day); err != nil {
		return nil, err
	}
	rows, err := tx.Query(ctx, `SELECT id, obligation_type, period, effective_due, effective_due - $1::date, status, liability_ugx,
			greatest(liability_ugx - amount_paid_ugx, 0), roles
		FROM tax_obligations WHERE status <> $2 AND alert_start <= $1 ORDER BY effective_due, id`, day, StatusVerified)
	if err != nil {
		return nil, fmt.Errorf("the obligations to alert: %w", err)
	}
	type open struct {
		alert TaxAlert
		roles []string
	}
	list, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (o open, err error) {
		a := &o.alert
		err = r.Scan(&a.ObligationID, &a.Type, &a.Period, &a.EffectiveDue, &a.DaysRemaining, &a.Status, &a.LiabilityUGX, &a.UnpaidUGX, &o.roles)
		return
	})
	if err != nil {
		return nil, fmt.Errorf("the obligations to alert: %w", err)
	}
	var reserve, unpaid int64
	if err := tx.QueryRow(ctx, `SELECT COALESCE(sum(debit_minor - credit_minor), 0)::bigint FROM journal_lines WHERE account_code = $1`,
		TaxReserveBank).Scan(&reserve); err != nil {
		return nil, fmt.Errorf("the tax reserve: %w", err)
	}
	for _, o := range list {
		unpaid += o.alert.UnpaidUGX
	}
	var out []TaxAlert
	for _, o := range list {
		a := o.alert
		a.Level, a.ReserveGapUGX, a.Channels = TaxAlertLevel(a.DaysRemaining), max(unpaid-reserve, 0), DeliveredChannels
		if a.Recipients, err = recipientsFor(ctx, tx, AlertRoles(a.Level, o.roles)); err != nil {
			return nil, err
		}
		for _, slot := range slots {
			if slot == SlotAfternoon && a.Level != LevelP1 {
				continue
			}
			a.Slot = slot
			logged, err := logAlert(ctx, tx, day, a)
			if err != nil {
				return nil, err
			}
			if logged {
				out = append(out, a)
			}
		}
	}
	return out, nil
}

// logAlert writes the alert's log row once; false when the slot already went.
func logAlert(ctx context.Context, tx pgx.Tx, day time.Time, a TaxAlert) (bool, error) {
	recipients, err := json.Marshal(a.Recipients)
	if err != nil {
		return false, err
	}
	tag, err := tx.Exec(ctx, `INSERT INTO tax_alert_logs (obligation_id, alert_date, slot, level, days_remaining, reserve_gap_ugx, recipients, channels)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8) ON CONFLICT (obligation_id, alert_date, slot) DO NOTHING`,
		a.ObligationID, day, a.Slot, a.Level, a.DaysRemaining, a.ReserveGapUGX, recipients, a.Channels)
	if err != nil {
		return false, fmt.Errorf("log the %s alert: %w", a.Type, err)
	}
	return tag.RowsAffected() == 1, nil
}

// taxDeadlineFindings are the obligations due on day or past their effective deadline and not verified: one P1 for them all.
func taxDeadlineFindings(ctx context.Context, tx pgx.Tx, day time.Time) ([]AuditException, error) {
	var overdue []string
	var unpaid int64
	err := tx.QueryRow(ctx, `SELECT COALESCE(array_agg(obligation_type || ' ' || period ORDER BY effective_due), '{}'),
			COALESCE(sum(greatest(liability_ugx - amount_paid_ugx, 0)), 0)::bigint
		FROM tax_obligations WHERE status <> $1 AND effective_due <= $2`, StatusVerified, day).Scan(&overdue, &unpaid)
	if err != nil {
		return nil, fmt.Errorf("the missed tax deadlines: %w", err)
	}
	if len(overdue) == 0 {
		return nil, nil
	}
	return []AuditException{{Rule: RuleTaxDeadline, Severity: SeverityP1, Variance: unpaid, Details: map[string]any{"obligations": overdue}}}, nil
}
