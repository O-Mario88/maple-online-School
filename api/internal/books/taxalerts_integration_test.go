package books_test

import (
	"context"
	"math/rand/v2"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/books"
	"github.com/O-Mario88/maple-online-School/api/internal/ledger"
	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

// The daily alerts (the tax alerts spec, sections 3 and 5): at 07:30 EAT every open obligation inside its 30 days
// alerts the roles its days left call for, in the app and by email, logged once per slot; on the due day and after,
// it is P1 and alerts again at 16:00, and the CEO hears too.
func TestTaxAlertsEscalateDailyUntilTheObligationIsClosed(t *testing.T) {
	y := 3000 + rand.IntN(900)
	clock := time.Date(y, time.December, 1, 4, 45, 0, 0, time.UTC) // 07:45 EAT
	w := testkit.New(t)
	mail := &sentMail{}
	h := books.NewHandler(w.Pool, w.Auth.RequireUser, books.WithMailer(mail, "https://app.maple.test"), books.WithClock(func() time.Time { return clock }))
	r := chi.NewRouter()
	w.Auth.Mount(r)
	h.Mount(r)
	w.Router = r
	accountant, cfo := w.Person("admin", "", 0), w.Person("admin", "", 0)
	ctx := context.Background()
	t.Cleanup(func() {
		err := pgx.BeginFunc(ctx, w.Pool, func(tx pgx.Tx) error {
			for _, q := range []string{
				`SELECT set_config('maple.ledger_purge', 'on', true) WHERE $1::date < $2::date`,
				`DELETE FROM tax_alert_logs WHERE obligation_id IN (SELECT id FROM tax_obligations WHERE statutory_due BETWEEN $1 AND $2)`,
				`DELETE FROM tax_obligations WHERE statutory_due BETWEEN $1 AND $2`,
				`DELETE FROM compliance_role_members WHERE added_by IN (SELECT id FROM accounts_user WHERE email LIKE '%@testkit.test') AND $1::date < $2::date`,
			} {
				if _, err := tx.Exec(ctx, q, time.Date(y, 1, 1, 0, 0, 0, 0, time.UTC), time.Date(y+1, 12, 31, 0, 0, 0, 0, time.UTC)); err != nil {
					return err
				}
			}
			return nil
		})
		if err != nil {
			t.Errorf("cleaning up: %v", err)
		}
	})
	for who, role := range map[int64]string{accountant: ledger.RoleAccountant, cfo: ledger.RoleCFO} {
		if code, got := w.Call(accountant, http.MethodPost, "/api/v1/command/compliance-roles/", map[string]any{"email": emailOf(t, w, who), "role": role}); code != http.StatusCreated {
			t.Fatalf("giving %s: %d %v", role, code, got)
		}
	}
	type logged struct {
		slot, level string
		days        int
		recipients  string
	}
	logs := func(kind, period string) []logged {
		rows, err := w.Pool.Query(ctx, `SELECT l.slot, l.level, l.days_remaining, l.recipients::text FROM tax_alert_logs l
			JOIN tax_obligations o ON o.id = l.obligation_id WHERE o.obligation_type = $1 AND o.period = $2 ORDER BY l.alert_date, l.slot DESC`, kind, period)
		if err != nil {
			t.Fatal(err)
		}
		out, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (l logged, err error) {
			err = r.Scan(&l.slot, &l.level, &l.days, &l.recipients)
			return
		})
		if err != nil {
			t.Fatal(err)
		}
		return out
	}
	november := time.Date(y, time.November, 1, 0, 0, 0, 0, time.UTC).Format("2006-01")
	due := ledger.EffectiveDue(time.Date(y, time.December, 15, 0, 0, 0, 0, time.UTC), nil)
	days := int(due.Sub(time.Date(y, time.December, 1, 0, 0, 0, 0, time.UTC)).Hours() / 24)

	sent, err := h.RunTaxAlerts(ctx, clock)
	if err != nil || sent == 0 {
		t.Fatalf("the morning run: %d %v", sent, err)
	}
	got := logs(ledger.ObligationWHT, november)
	if len(got) != 1 || got[0].slot != ledger.SlotMorning || got[0].level != ledger.TaxAlertLevel(days) || got[0].days != days ||
		!strings.Contains(got[0].recipients, emailOf(t, w, accountant)) {
		t.Fatalf("November's WHT on 1 December: %+v", got)
	}
	var inbox int
	if err := w.Pool.QueryRow(ctx, `SELECT count(*) FROM inbox_notifications WHERE user_id = $1 AND kind = 'tax_alert'`, accountant).Scan(&inbox); err != nil || inbox == 0 {
		t.Errorf("the accountant's inbox: %d %v", inbox, err)
	}
	mailed := len(mail.sent)
	if mailed == 0 {
		t.Error("no email was sent")
	}
	// D-35: the notice and the email open the tax page, not the API's address.
	var link string
	if err := w.Pool.QueryRow(ctx, `SELECT link FROM inbox_notifications WHERE user_id = $1 AND kind = 'tax_alert' LIMIT 1`, accountant).Scan(&link); err != nil || link != "/command/finance/tax" {
		t.Errorf("the tax notice opens the tax page: %q %v", link, err)
	}
	for _, m := range mail.sent {
		if !strings.Contains(m.Body, "/command/finance/tax") || strings.Contains(m.Body, "/api/") {
			t.Errorf("the tax email links the tax page: %q", m.Body)
		}
	}
	if again, err := h.RunTaxAlerts(ctx, clock.Add(time.Hour)); err != nil || again != 0 || len(mail.sent) != mailed {
		t.Errorf("a second morning run sent %d: %v", again, err)
	}

	clock = time.Date(due.Year(), due.Month(), due.Day(), 13, 5, 0, 0, time.UTC) // 16:05 EAT on the due day
	if _, err := h.RunTaxAlerts(ctx, clock); err != nil {
		t.Fatal(err)
	}
	got = logs(ledger.ObligationWHT, november)
	if len(got) != 3 || got[1].level != ledger.LevelP1 || got[2].slot != ledger.SlotAfternoon || got[2].level != ledger.LevelP1 ||
		!strings.Contains(got[2].recipients, emailOf(t, w, cfo)) {
		t.Errorf("November's WHT on its due day: %+v", got)
	}
}
