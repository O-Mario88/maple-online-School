package schoolbooks_test

import (
	"context"
	"net/http"
	"slices"
	"testing"
	"time"
)

// A school's PAYE and NSSF deadline alerts (the school payroll spec, section 5): from 30 days before the 15th the
// Bursar is told; from 14 days the Head Teacher too; from 5 days the Director; on the day and after, everyone, twice
// a day. Each alert goes once per slot to the app inbox, is logged for good, and stops once the run is remitted.
func TestSchoolPayrollDeadlineAlertsEscalateUntilRemitted(t *testing.T) {
	s := setup(t)
	runPath, _ := approvedNovember(t, s)
	ctx := context.Background()
	eat := time.FixedZone("EAT", 3*60*60)
	type logged struct {
		level      string
		recipients []int64
	}
	alertsOn := func(at time.Time) []logged {
		t.Helper()
		if _, err := s.books.RunSchoolTaxAlerts(ctx, at); err != nil {
			t.Fatal(err)
		}
		rows, err := s.Pool.Query(ctx, `SELECT level, recipients FROM school_tax_alert_logs WHERE school_id = $1 AND alert_date = $2 ORDER BY slot DESC`,
			s.id, at.In(eat).Format(time.DateOnly))
		if err != nil {
			t.Fatal(err)
		}
		defer rows.Close()
		var out []logged
		for rows.Next() {
			var l logged
			if err := rows.Scan(&l.level, &l.recipients); err != nil {
				t.Fatal(err)
			}
			out = append(out, l)
		}
		return out
	}

	if got := alertsOn(time.Date(2026, time.November, 10, 8, 0, 0, 0, eat)); len(got) != 0 {
		t.Errorf("35 days out: %v", got)
	}
	got := alertsOn(time.Date(2026, time.November, 20, 8, 0, 0, 0, eat))
	if len(got) != 1 || got[0].level != "INFO_PREP" || !slices.Equal(got[0].recipients, []int64{s.bursar}) {
		t.Errorf("25 days out, the Bursar alone: %v", got)
	}
	if again := alertsOn(time.Date(2026, time.November, 20, 9, 0, 0, 0, eat)); len(again) != 1 {
		t.Errorf("the same slot twice: %v", again)
	}
	got = alertsOn(time.Date(2026, time.December, 5, 8, 0, 0, 0, eat))
	if len(got) != 1 || got[0].level != "ACTION_DUE" || !slices.Contains(got[0].recipients, s.head) || !slices.Contains(got[0].recipients, s.bursar) {
		t.Errorf("10 days out, with the Head Teacher: %v", got)
	}
	got = alertsOn(time.Date(2026, time.December, 15, 16, 30, 0, 0, eat))
	if len(got) != 2 || got[0].level != "P1_CRITICAL" || got[1].level != "P1_CRITICAL" {
		t.Errorf("the due day, morning and afternoon: %v", got)
	}
	var inbox int
	if err := s.Pool.QueryRow(ctx, `SELECT count(*) FROM inbox_notifications WHERE user_id = $1 AND kind = 'school_tax_alert'`, s.head).Scan(&inbox); err != nil || inbox != 3 {
		t.Errorf("the Head Teacher's inbox: %d %v", inbox, err)
	}

	if code, res := s.Call(s.bursar, http.MethodPost, runPath+"remittance/", map[string]any{"ura_prn": "2260000123456", "nssf_receipt": "NSSF-R-778"}); code != http.StatusOK {
		t.Fatalf("remit: %d %v", code, res)
	}
	if got := alertsOn(time.Date(2026, time.December, 16, 8, 0, 0, 0, eat)); len(got) != 0 {
		t.Errorf("after the remittance: %v", got)
	}
	if _, err := s.Pool.Exec(ctx, `UPDATE school_tax_alert_logs SET level = 'x' WHERE school_id = $1`, s.id); err == nil {
		t.Error("an alert log changed")
	}
}
