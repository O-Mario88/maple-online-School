package schoolbooks

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"slices"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/ledger"
	"github.com/O-Mario88/maple-online-School/api/internal/signup"
)

// A school's PAYE and NSSF deadline alerts (Edwin's school payroll spec, section 5; phase 29e). Each approved run
// not yet remitted is due on the 15th of the next month, brought forward to the business day before a weekend or
// public holiday. From 30 days before, it alerts at 07:30 EAT each day by the ladder Maple's own tax alerts use: the
// Bursar first; from 14 days the Head Teacher too; from 5 days the Director; on the day and after, everyone again at
// 16:00. Each alert goes once per run, day and slot to the app inbox and by email, and is logged for good.

// schoolPayrollPath is where an alert's link opens: the school's books.
const schoolPayrollPath = "/admin/finance/accounting"

// WithMailer emails the school's tax alerts, linking into the app at appURL.
func (h *Handler) WithMailer(m signup.Mailer, appURL string) *Handler {
	h.mail, h.appURL = m, strings.TrimSuffix(appURL, "/")
	return h
}

// schoolAlert is one alert to send.
type schoolAlert struct {
	school, run int64
	month       time.Time
	due         time.Time
	level       string
	days        int
	amount      int64
	recipients  []int64
}

// alertCircle is who hears about a school's deadline at a level.
func alertCircle(ctx context.Context, tx pgx.Tx, school int64, level string) ([]int64, error) {
	profiles := []string{"bursar"}
	heads := level != ledger.LevelInfoPrep
	if level == ledger.LevelUrgent || level == ledger.LevelP1 {
		profiles = append(profiles, "director")
	}
	rows, err := tx.Query(ctx, `SELECT user_id FROM fin_staff WHERE school_id = $1 AND profile = ANY($2)
		UNION SELECT user_id FROM institutions_institutionmembership WHERE $3 AND institution_id = $1 AND role = 'headteacher' AND status = 'active'
		ORDER BY 1`, school, profiles, heads)
	if err != nil {
		return nil, fmt.Errorf("who hears the school's alert: %w", err)
	}
	return pgx.CollectRows(rows, pgx.RowTo[int64])
}

// RunSchoolTaxAlerts sends every school's payroll deadline alerts due by now and answers how many went.
func (h *Handler) RunSchoolTaxAlerts(ctx context.Context, now time.Time) (int, error) {
	day, slots := ledger.TaxAlertSlots(now)
	if len(slots) == 0 {
		return 0, nil
	}
	var sent []schoolAlert
	err := pgx.BeginFunc(ctx, h.pool, func(tx pgx.Tx) error {
		due, err := dueSchoolAlerts(ctx, tx, day)
		if err != nil {
			return err
		}
		for _, a := range due {
			if a.recipients, err = alertCircle(ctx, tx, a.school, a.level); err != nil {
				return err
			}
			for _, slot := range slots {
				if slot == ledger.SlotAfternoon && a.level != ledger.LevelP1 {
					continue
				}
				var id int64
				err := tx.QueryRow(ctx, `INSERT INTO school_tax_alert_logs (school_id, run_id, effective_due, alert_date, slot, level, days_remaining,
						amount_ugx, recipients, channels)
					VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) ON CONFLICT (run_id, alert_date, slot) DO NOTHING RETURNING id`,
					a.school, a.run, a.due, day, slot, a.level, a.days, a.amount, a.recipients, ledger.DeliveredChannels).Scan(&id)
				if errors.Is(err, pgx.ErrNoRows) {
					continue
				}
				if err != nil {
					return fmt.Errorf("log the school's alert: %w", err)
				}
				for _, user := range a.recipients {
					if _, err := tx.Exec(ctx, `INSERT INTO inbox_notifications (user_id, kind, title, body, link) VALUES ($1, 'school_tax_alert', $2, $3, $4)`,
						user, a.title(), a.body(), schoolPayrollPath); err != nil {
						return fmt.Errorf("put the school's alert in the inbox: %w", err)
					}
				}
				sent = append(sent, a)
			}
		}
		return nil
	})
	if err != nil {
		return 0, err
	}
	h.emailAlerts(ctx, sent)
	return len(sent), nil
}

// dueSchoolAlerts is every approved, unremitted run within its alert window on day.
func dueSchoolAlerts(ctx context.Context, tx pgx.Tx, day time.Time) ([]schoolAlert, error) {
	rows, err := tx.Query(ctx, `SELECT r.school_id, r.id, r.month, COALESCE(sum(l.paye_ugx + l.employee_nssf_ugx + l.employer_nssf_ugx + l.lst_ugx), 0)::bigint
		FROM payroll_runs r JOIN payroll_lines l ON l.run_id = r.id
		WHERE r.status = 'APPROVED' AND NOT EXISTS (SELECT 1 FROM payroll_remittances m WHERE m.run_id = r.id)
		GROUP BY r.id ORDER BY r.school_id, r.month`)
	if err != nil {
		return nil, fmt.Errorf("unremitted payroll: %w", err)
	}
	var all []schoolAlert
	for rows.Next() {
		var a schoolAlert
		if err := rows.Scan(&a.school, &a.run, &a.month, &a.amount); err != nil {
			rows.Close()
			return nil, fmt.Errorf("unremitted payroll: %w", err)
		}
		all = append(all, a)
	}
	rows.Close()
	if err := rows.Err(); err != nil || len(all) == 0 {
		return nil, err
	}
	gazetted, err := ledger.GazettedHolidays(ctx, tx, day.AddDate(0, -2, 0), day.AddDate(0, 2, 0))
	if err != nil {
		return nil, err
	}
	out := all[:0]
	for _, a := range all {
		next := a.month.AddDate(0, 1, 0)
		a.due = ledger.EffectiveDue(time.Date(next.Year(), next.Month(), remitDay, 0, 0, 0, 0, time.UTC), gazetted)
		a.days = int(a.due.Sub(day).Hours() / 24)
		if a.days > ledger.AlertLeadDays {
			continue
		}
		a.level = ledger.TaxAlertLevel(a.days)
		out = append(out, a)
	}
	return slices.Clip(out), nil
}

func (a schoolAlert) title() string {
	when := a.month.Format("January 2006")
	switch {
	case a.days < 0:
		return fmt.Sprintf("%s's PAYE and NSSF are %d days overdue", when, -a.days)
	case a.days == 0:
		return fmt.Sprintf("%s's PAYE and NSSF are due today", when)
	}
	return fmt.Sprintf("%s's PAYE and NSSF are due in %d days", when, a.days)
}

func (a schoolAlert) body() string {
	return fmt.Sprintf("UGX %d of PAYE, NSSF and Local Service Tax withheld for %s is due by %s. Pay URA and NSSF and record the PRN and the NSSF receipt; "+
		"late PAYE and NSSF cost penalties and interest, and NSSF adds 5%% a month.", a.amount, a.month.Format("January 2006"), a.due.Format("Monday 2 January 2006"))
}

// emailAlerts emails each recipient; a failed email is logged, the inbox already has the alert.
func (h *Handler) emailAlerts(ctx context.Context, sent []schoolAlert) {
	if h.mail == nil || len(sent) == 0 {
		return
	}
	for _, a := range sent {
		for _, user := range a.recipients {
			var email string
			if err := h.pool.QueryRow(ctx, `SELECT email FROM accounts_user WHERE id = $1`, user).Scan(&email); err != nil || email == "" {
				continue
			}
			msg := signup.Message{To: email, Subject: "School tax alert. " + a.title(), Body: a.body() + "\n\n" + h.appURL + schoolPayrollPath}
			if err := h.mail.Send(ctx, msg); err != nil {
				slog.Error("school books: tax alert email", "run", a.run, "to", user, "err", err)
			}
		}
	}
}
