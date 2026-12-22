package books

import (
	"context"
	"fmt"
	"log/slog"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/ledger"
	"github.com/O-Mario88/maple-online-School/api/internal/signup"
)

// The daily tax alerts' delivery (Edwin's tax alerts spec, section 5; phase 28b): the ledger logs each alert once per
// slot and the same transaction puts it in each recipient's inbox; the emails go after it commits.

var levelTitles = map[string]string{
	ledger.LevelInfoPrep:  "Prepare",
	ledger.LevelActionDue: "Action due",
	ledger.LevelUrgent:    "Urgent",
	ledger.LevelP1:        "P1, overdue or due today",
}

// taxPageLink is the page in Maple Command where the obligations are filed, which an alert opens.
const taxPageLink = "/command/finance/tax"

var obligationNames = map[string]string{
	ledger.ObligationWHT:      "Withholding tax return and payment",
	ledger.ObligationVAT:      "VAT return and payment",
	ledger.ObligationCITM6:    "First provisional corporate tax (50%)",
	ledger.ObligationCITM12:   "Second provisional corporate tax",
	ledger.ObligationCITFinal: "Final corporate tax return",
}

func alertTitle(a ledger.TaxAlert) string {
	when := fmt.Sprintf("due in %d days", a.DaysRemaining)
	switch {
	case a.DaysRemaining == 0:
		when = "due today"
	case a.DaysRemaining < 0:
		when = fmt.Sprintf("%d days overdue", -a.DaysRemaining)
	}
	return fmt.Sprintf("%s: %s, %s, %s", levelTitles[a.Level], obligationNames[a.Type], a.Period, when)
}

func alertBody(a ledger.TaxAlert) string {
	lines := []string{
		fmt.Sprintf("Deadline: %s (moved off weekends and public holidays).", a.EffectiveDue.Format("Monday 2 January 2006")),
		fmt.Sprintf("Liability in the ledger: UGX %d. Still unpaid: UGX %d.", a.LiabilityUGX, a.UnpaidUGX),
		"Status: " + strings.ReplaceAll(strings.ToLower(a.Status), "_", " ") + ".",
	}
	if a.ReserveGapUGX > 0 {
		lines = append(lines, fmt.Sprintf("The tax reserve bank (1008) is UGX %d short of what is owed.", a.ReserveGapUGX))
	}
	if a.Level == ledger.LevelP1 {
		lines = append(lines, "Teacher and vendor payouts are frozen until this is filed, paid and verified.")
	}
	return strings.Join(append(lines, "This alert repeats daily until a second admin verifies the filing and payment."), "\n")
}

// RunTaxAlerts sends the alerts due by now and answers how many alerts went.
func (h *Handler) RunTaxAlerts(ctx context.Context, now time.Time) (int, error) {
	var alerts []ledger.TaxAlert
	err := pgx.BeginFunc(ctx, h.pool, func(tx pgx.Tx) (err error) {
		if alerts, err = ledger.DueTaxAlerts(ctx, tx, now); err != nil {
			return err
		}
		for _, a := range alerts {
			for _, p := range a.Recipients {
				if _, err := tx.Exec(ctx, `INSERT INTO inbox_notifications (user_id, kind, title, body, link) VALUES ($1, 'tax_alert', $2, $3, $4)`,
					p.UserID, alertTitle(a), alertBody(a), taxPageLink); err != nil {
					return fmt.Errorf("put the tax alert in the inbox: %w", err)
				}
			}
		}
		return nil
	})
	if err != nil {
		return 0, err
	}
	for _, a := range alerts {
		for _, p := range a.Recipients {
			if h.mail == nil || p.Email == "" {
				continue
			}
			msg := signup.Message{To: p.Email, Subject: "Maple tax alert. " + alertTitle(a), Body: alertBody(a) + "\n\n" + h.appURL + taxPageLink}
			if err := h.mail.Send(ctx, msg); err != nil {
				slog.Error("books: tax alert email", "obligation", a.ObligationID, "to", p.UserID, "err", err)
			}
		}
	}
	return len(alerts), nil
}
