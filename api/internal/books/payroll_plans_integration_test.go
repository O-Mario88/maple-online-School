package books_test

import (
	"context"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

// payrollForward brings figures forward on the Payroll page for the test, and takes them away when it ends.
func payrollForward(t *testing.T, w *testkit.World, rows map[[2]string]int64) {
	t.Helper()
	for k, amount := range rows {
		if _, err := w.Pool.Exec(t.Context(), `INSERT INTO maple_brought_forward (page, measure, period, amount) VALUES ('payroll', $1, $2, $3)`,
			k[0], k[1], amount); err != nil {
			t.Fatalf("bring forward %v: %v", k, err)
		}
	}
	t.Cleanup(func() {
		for k := range rows {
			_, _ = w.Pool.Exec(context.Background(), `DELETE FROM maple_brought_forward WHERE page = 'payroll' AND measure = $1 AND period = $2`, k[0], k[1])
		}
	})
}

// closedRun submits a month's run and has two other admins approve it.
func closedRun(t *testing.T, w *testkit.World, period string) {
	t.Helper()
	preparer, first, second := w.Person("admin", "", 0), w.Person("admin", "", 0), w.Person("admin", "", 0)
	w.Call(preparer, http.MethodPost, payrollPath+"runs/", map[string]any{"period": period})
	if code, got := w.Call(preparer, http.MethodPost, payrollPath+"runs/"+period+"/submit/", map[string]any{"variance_reviewed": true}); code != http.StatusOK {
		t.Fatalf("submit %s: %d %v", period, code, got)
	}
	for _, who := range []int64{first, second} {
		if code, got := w.Call(who, http.MethodPost, payrollPath+"runs/"+period+"/approve/", nil); code != http.StatusOK {
			t.Fatalf("approve %s: %d %v", period, code, got)
		}
	}
}

func money(m map[string]any, key string) int64 { return int64(m[key].(float64)) }

func TestThePayrollPageAddsWhatItBroughtForwardToItsStaff(t *testing.T) {
	w := world(t)
	admin := w.Person("admin", "", 0)
	staffer(t, w, "Test Forward", "permanent", 2_000_000)
	before := payroll(t, w, admin)["totals"].(map[string]any)
	payrollForward(t, w, map[[2]string]int64{{"cost", "all"}: 5_000_000, {"net", "all"}: 3_000_000, {"staff", "all"}: 10})
	after := payroll(t, w, admin)["totals"].(map[string]any)
	if money(after, "cost")-money(before, "cost") != 5_000_000 || money(after, "net")-money(before, "net") != 3_000_000 || money(after, "staff")-money(before, "staff") != 10 {
		t.Errorf("the totals add what the page brought forward: before %v after %v", before, after)
	}
}

func TestTheTrendRunsTwelveMonthsToTheLastClosedRun(t *testing.T) {
	w := world(t)
	admin := w.Person("admin", "", 0)
	staffer(t, w, "Test Trend", "permanent", 4_000_000)
	closedRun(t, w, "2091-04")
	payrollForward(t, w, map[[2]string]int64{
		{"cost", "2091-03"}: 7_000_000, {"net", "2091-03"}: 5_000_000,
		{"cost", "2091-04"}: 1_000_000,
		{"cost", "2090-04"}: 6_000_000,
	})
	page := payroll(t, w, admin)
	months := page["by_month"].([]any)
	if len(months) != 12 || months[11].(map[string]any)["period"] != "2091-04" || months[0].(map[string]any)["period"] != "2090-05" {
		t.Fatalf("twelve months to the last closed run: %v", months)
	}
	if march := months[10].(map[string]any); money(march, "cost") != 7_000_000 || money(march, "net") != 5_000_000 {
		t.Errorf("a month with no run is what it brought forward: %v", march)
	}
	april := months[11].(map[string]any)
	aprilRun := run(t, page, "2091-04")["totals"].(map[string]any)
	if money(april, "cost") != money(aprilRun, "cost") || money(aprilRun, "cost") < 1_000_000+4_000_000 {
		t.Errorf("a month with a run is the run, and the run adds what its month brought forward: %v %v", april, aprilRun)
	}
	if page["closed_period"] != "2091-04" || money(page, "last_year_cost") != 6_000_000 {
		t.Errorf("the closed month and its cost a year before: %v %v", page["closed_period"], page["last_year_cost"])
	}
}

func TestTheCalendarListsTheComingPayrollsAndABonusRunPaysItsAmount(t *testing.T) {
	w := world(t)
	admin := w.Person("admin", "", 0)
	staffer(t, w, "Test Calendar", "permanent", 1_000_000)
	soon, past := time.Now().AddDate(0, 0, 5).Format(time.DateOnly), time.Now().AddDate(0, 0, -5).Format(time.DateOnly)
	for _, c := range []struct{ label, on string }{{"Test Payroll Soon", soon}, {"Test Payroll Past", past}} {
		if _, err := w.Pool.Exec(t.Context(), `INSERT INTO maple_payroll_calendar (label, run_on, position) VALUES ($1, $2, 1)`, c.label, c.on); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := w.Pool.Exec(t.Context(), `INSERT INTO maple_payroll_runs (period, kind, amount_ugx) VALUES ('2092-12-01', 'bonus', 84000000)`); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		_, _ = w.Pool.Exec(context.Background(), `DELETE FROM maple_payroll_calendar WHERE label LIKE 'Test Payroll %'`)
	})
	page := payroll(t, w, admin)
	var labels []string
	for _, c := range page["calendar"].([]any) {
		labels = append(labels, c.(map[string]any)["label"].(string))
	}
	if len(labels) == 0 || labels[len(labels)-1] != "Test Payroll Soon" {
		t.Errorf("only the coming payrolls: %v", labels)
	}
	for _, x := range page["runs"].([]any) {
		r := x.(map[string]any)
		if r["period"] == "2092-12" {
			if r["kind"] != "bonus" || money(r["totals"].(map[string]any), "cost") != 84_000_000 {
				t.Errorf("the bonus run: %v", r)
			}
			return
		}
	}
	t.Errorf("the bonus run is listed: %v", page["runs"])
}

func TestStatutoryPaymentsAreRecordedOnceForAClosedMonth(t *testing.T) {
	w := world(t)
	admin := w.Person("admin", "", 0)
	staffer(t, w, "Test Statutory", "permanent", 3_000_000)
	closedRun(t, w, "2093-02")
	t.Cleanup(func() {
		_, _ = w.Pool.Exec(context.Background(), `DELETE FROM maple_statutory_payments WHERE period >= $1`, testPeriodsFrom)
	})
	path := payrollPath + "statutory/"
	if code, _ := w.Call(admin, http.MethodPost, path, map[string]any{"period": "2093-03", "reference": "2260001234567"}); code != http.StatusConflict {
		t.Errorf("a month with no closed run: %d", code)
	}
	if code, _ := w.Call(admin, http.MethodPost, path, map[string]any{"period": "2093-02", "reference": " "}); code != http.StatusBadRequest {
		t.Errorf("no reference: %d", code)
	}
	code, page := w.Call(admin, http.MethodPost, path, map[string]any{"period": "2093-02", "reference": "2260001234567"})
	if code != http.StatusCreated {
		t.Fatalf("recording the payment: %d %v", code, page)
	}
	if s := page["statutory"].(map[string]any); s["period"] != "2093-02" || s["paid_ref"] != "2260001234567" || s["due_on"] != "2093-03-15" {
		t.Errorf("the month's statutory payments: %v", s)
	}
	if code, _ := w.Call(admin, http.MethodPost, path, map[string]any{"period": "2093-02", "reference": "2260001234568"}); code != http.StatusConflict {
		t.Errorf("paying twice: %d", code)
	}
}

func TestLookingAtPayIsLogged(t *testing.T) {
	w := world(t)
	admin := w.Person("admin", "", 0)
	ref := staffer(t, w, "Test Viewed", "permanent", 3_000_000)
	count := func() (n int) {
		_ = w.Pool.QueryRow(t.Context(), `SELECT count(*) FROM maple_payroll_access WHERE by_user_id = $1`, admin).Scan(&n)
		return n
	}
	if code, _ := w.Call(admin, http.MethodPost, payrollPath+"access/", map[string]any{"action": "payslip_viewed", "staff_ref": ref}); code != http.StatusNoContent {
		t.Errorf("a payslip viewed: %d", code)
	}
	if code, _ := w.Call(admin, http.MethodPost, payrollPath+"access/", map[string]any{"action": "salaries_shown"}); code != http.StatusNoContent {
		t.Errorf("salaries shown: %d", code)
	}
	if code, _ := w.Call(admin, http.MethodPost, payrollPath+"access/", map[string]any{"action": "payslip_viewed", "staff_ref": "MPL-0000"}); code != http.StatusNotFound {
		t.Errorf("someone who isn't on the payroll: %d", code)
	}
	if code, _ := w.Call(admin, http.MethodPost, payrollPath+"access/", map[string]any{"action": "deleted"}); code != http.StatusBadRequest {
		t.Errorf("an unknown action: %d", code)
	}
	if n := count(); n != 2 {
		t.Errorf("two looks logged, got %d", n)
	}
	teacher := w.Person("teacher", "", 0)
	if code, _ := w.Call(teacher, http.MethodPost, payrollPath+"access/", map[string]any{"action": "salaries_shown"}); code != http.StatusForbidden {
		t.Errorf("a teacher: %d", code)
	}
}

func TestAPayslipIsEmailedToThePersonAndLogged(t *testing.T) {
	w, _, mail := payWorld(t)
	admin := w.Person("admin", "", 0)
	ref := staffer(t, w, "Test Payslip", "permanent", 3_000_000)
	send := func() (int, map[string]any) {
		return w.Call(admin, http.MethodPost, payrollPath+"staff/"+ref+"/payslip/", nil)
	}
	if code, got := send(); code != http.StatusConflict || got["code"] != "no_email" {
		t.Errorf("someone with no email address: %d %v", code, got)
	}
	if _, err := w.Pool.Exec(t.Context(), `UPDATE maple_staff SET email = 'payslip@staff.maple.test' WHERE ref = $1`, ref); err != nil {
		t.Fatal(err)
	}
	if code, got := send(); code != http.StatusNoContent {
		t.Fatalf("sending the payslip: %d %v", code, got)
	}
	if len(mail.sent) != 1 || mail.sent[0].To != "payslip@staff.maple.test" || !strings.Contains(mail.sent[0].Body, "2,048,000") {
		t.Errorf("the payslip email, with the net pay: %+v", mail.sent)
	}
	var n int
	_ = w.Pool.QueryRow(t.Context(), `SELECT count(*) FROM maple_payroll_access WHERE by_user_id = $1 AND action = 'payslip_sent'`, admin).Scan(&n)
	if n != 1 {
		t.Errorf("the send is logged: %d", n)
	}
}
