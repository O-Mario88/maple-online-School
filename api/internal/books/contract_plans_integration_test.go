package books_test

import (
	"context"
	"math"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

// contractsForward brings figures forward on the Contracts page for the test, and takes them away when it ends.
func contractsForward(t *testing.T, w *testkit.World, rows map[[2]string]int64) {
	t.Helper()
	t.Cleanup(func() {
		for k := range rows {
			_, _ = w.Pool.Exec(context.Background(), `DELETE FROM maple_brought_forward WHERE page = 'contracts' AND measure = $1 AND period = $2`, k[0], k[1])
		}
	})
	for k, amount := range rows {
		if _, err := w.Pool.Exec(t.Context(), `INSERT INTO maple_brought_forward (page, measure, period, amount) VALUES ('contracts', $1, $2, $3)`,
			k[0], k[1], amount); err != nil {
			t.Fatalf("bring forward %v: %v", k, err)
		}
	}
}

func eatToday() time.Time {
	eat := time.FixedZone("EAT", 3*60*60)
	y, m, d := time.Now().In(eat).Date()
	return time.Date(y, m, d, 0, 0, 0, 0, time.UTC)
}

func contractsPage(t *testing.T, w *testkit.World, admin int64) map[string]any {
	t.Helper()
	code, page := w.Call(admin, http.MethodGet, contractsPath, nil)
	if code != http.StatusOK {
		t.Fatalf("list: %d %v", code, page)
	}
	return page
}

func lastMonth(page map[string]any) map[string]any {
	trend := page["trend"].([]any)
	return trend[len(trend)-1].(map[string]any)
}

// dueSoon signs a contract and moves its end into the renewal window, with the school's billing contact.
func dueSoon(t *testing.T, w *testkit.World, admin int64, institution, email string) string {
	t.Helper()
	body := schoolPlan("2027-01-01")
	body["institution"] = institution
	number := signed(t, w, admin, body)
	ends := eatToday().AddDate(0, 0, 40)
	if _, err := w.Pool.Exec(t.Context(), `UPDATE maple_contracts SET starts_on = $2, ends_on = $3, contact_email = $4 WHERE number = $1`,
		number, ends.AddDate(-1, 0, 1), ends, email); err != nil {
		t.Fatal(err)
	}
	return number
}

func TestTheContractsPageBringsThePlatformsFiguresForward(t *testing.T) {
	w := world(t)
	admin := w.Person("admin", "", 0)
	cleanContracts(t, w, admin)
	today := eatToday()
	month, year := today.Format("2006-01"), today.Format("2006")
	before := contractsPage(t, w, admin)
	f0 := before["figures"].(map[string]any)

	contractsForward(t, w, map[[2]string]int64{
		{"active", "all"}: 100, {"tcv", "all"}: 5_000_000_000, {"acv", "all"}: 2_000_000_000, {"discounts", "all"}: 90_000_000,
		{"commissions", "all"}: 70_000_000, {"draft", "all"}: 6, {"negotiation", "all"}: 9, {"renewal_due", "all"}: 12,
		{"expired", "all"}: 4, {"type:service", "all"}: 20, {"last_year_active", "all"}: 80, {"last_year_acv", "all"}: 1_500_000_000,
		{"last_year_revenue", "all"}: 900_000_000, {"revenue", year}: 1_200_000_000,
		{"billed", month}: 300_000_000, {"contracted", month}: 350_000_000,
	})
	page := contractsPage(t, w, admin)
	f := page["figures"].(map[string]any)
	life, life0 := f["lifecycle"].(map[string]any), f0["lifecycle"].(map[string]any)
	for key, want := range map[string]int64{"active": 100, "tcv_ugx": 5_000_000_000, "acv_ugx": 2_000_000_000, "discounts_ugx": 90_000_000, "commissions_ugx": 70_000_000} {
		if got := money(f, key) - money(f0, key); got != want {
			t.Errorf("%s brought forward: %d, want %d", key, got, want)
		}
	}
	for key, want := range map[string]int64{"draft": 6, "negotiation": 9, "active": 100, "renewal_due": 12, "expired": 4} {
		if got := money(life, key) - money(life0, key); got != want {
			t.Errorf("lifecycle %s brought forward: %d, want %d", key, got, want)
		}
	}
	if got := money(f, "revenue_ugx") - money(f0, "revenue_ugx"); got != 1_200_000_000 {
		t.Errorf("this year's revenue: %d", got)
	}
	last := f["last_year"].(map[string]any)
	if money(last, "active") < 80 || money(last, "acv_ugx") < 1_500_000_000 || money(last, "revenue_ugx") < 900_000_000 {
		t.Errorf("last year's figures: %v", last)
	}
	services := func(f map[string]any) int64 {
		for _, x := range f["by_type"].([]any) {
			if x.(map[string]any)["type"] == "Service" {
				return money(x.(map[string]any), "count")
			}
		}
		return 0
	}
	if got := services(f) - services(f0); got != 20 {
		t.Errorf("service contracts brought forward: %d", got)
	}

	trend := page["trend"].([]any)
	if len(trend) != 10 || lastMonth(page)["period"] != month {
		t.Fatalf("ten months to this one: %v", trend)
	}
	if got := money(lastMonth(page), "billed_ugx") - money(lastMonth(before), "billed_ugx"); got != 300_000_000 {
		t.Errorf("this month's billing brought forward: %d", got)
	}

	// A contract signed and running this month adds a twelfth of its annual value to the month's contracted value.
	start := time.Date(today.Year(), today.Month(), 1, 0, 0, 0, 0, time.UTC)
	body := schoolPlan(start.Format(time.DateOnly))
	body["value_ugx"] = 120_000_000
	before = contractsPage(t, w, admin)
	if _, err := w.Pool.Exec(t.Context(), `UPDATE maple_contracts SET starts_on = $2 WHERE number = $1`,
		signed(t, w, admin, body), start); err != nil {
		t.Fatal(err)
	}
	after := contractsPage(t, w, admin)
	if got := money(lastMonth(after), "contracted_ugx") - money(lastMonth(before), "contracted_ugx"); got != int64(math.Round(120_000_000.0/12)) {
		t.Errorf("a new contract's month: %d", got)
	}
}

func TestRenewalNoticesAreEmailedToTheSchoolsBillingContact(t *testing.T) {
	w, _, mail := payWorld(t)
	admin := w.Person("admin", "", 0)
	cleanContracts(t, w, admin)
	due := dueSoon(t, w, admin, "Notice Hill School", "bursar@noticehill.school.test")
	quiet := dueSoon(t, w, admin, "Quiet Hill School", "")
	later := signed(t, w, admin, schoolPlan("2027-01-01"))
	send := func(numbers ...string) (int, map[string]any) {
		return w.Call(admin, http.MethodPost, contractsPath+"notices/", map[string]any{"numbers": numbers})
	}

	if code, got := send(); code != http.StatusBadRequest {
		t.Errorf("no contracts: %d %v", code, got)
	}
	if code, got := send(later); code != http.StatusConflict || got["code"] != "not_due" {
		t.Errorf("a contract not yet due for renewal: %d %v", code, got)
	}
	code, got := send(due, quiet)
	if code != http.StatusOK {
		t.Fatalf("send: %d %v", code, got)
	}
	if sent := got["sent"].([]any); len(sent) != 1 || sent[0] != "Notice Hill School" {
		t.Errorf("sent to: %v", got)
	}
	if missing := got["no_email"].([]any); len(missing) != 1 || missing[0] != "Quiet Hill School" {
		t.Errorf("no email on file for: %v", got)
	}
	if len(mail.sent) != 1 || mail.sent[0].To != "bursar@noticehill.school.test" || !strings.Contains(mail.sent[0].Body, due) {
		t.Errorf("the notice email: %+v", mail.sent)
	}
	c, _ := contractListed(t, w, admin, due)
	if e := c["events"].([]any)[0].(map[string]any); e["kind"] != "notice" || c["amended"] != false {
		t.Errorf("the notice is in the contract's history, and is no amendment: %v %v", c["events"], c["amended"])
	}
	student := w.Person("student", "", 0)
	if code, _ := w.Call(student, http.MethodPost, contractsPath+"notices/", map[string]any{"numbers": []string{due}}); code != http.StatusForbidden {
		t.Errorf("a student sends notices: %d", code)
	}
}

func TestAnAdminTakesContractsOnAsTheirAccountManager(t *testing.T) {
	w := world(t)
	admin := w.Person("admin", "", 0)
	cleanContracts(t, w, admin)
	number := signed(t, w, admin, schoolPlan("2027-01-01"))
	assign := func(numbers ...string) (int, map[string]any) {
		return w.Call(admin, http.MethodPost, contractsPath+"manager/", map[string]any{"numbers": numbers})
	}
	if code, got := assign(); code != http.StatusBadRequest {
		t.Errorf("no contracts: %d %v", code, got)
	}
	if code, got := assign("CON-1999-0001"); code != http.StatusNotFound {
		t.Errorf("an unknown contract: %d %v", code, got)
	}
	code, got := assign(number)
	if code != http.StatusOK || money(got, "assigned") != 1 {
		t.Fatalf("assign: %d %v", code, got)
	}
	c, _ := contractListed(t, w, admin, number)
	events := c["events"].([]any)
	if c["account_manager"] == "" || c["account_manager"] != got["manager"] || events[0].(map[string]any)["kind"] != "manager" {
		t.Errorf("the account manager and the history: %v %v", c["account_manager"], events)
	}
}

func TestTheSelectedContractsDownloadAsAPDF(t *testing.T) {
	w := world(t)
	admin := w.Person("admin", "", 0)
	cleanContracts(t, w, admin)
	body := schoolPlan("2027-01-01")
	body["institution"] = "Register Hill School"
	number := draftContract(t, w, admin, body)["number"].(string)
	code, pdf := w.Raw(admin, httptest.NewRequest(http.MethodGet, contractsPath+"pdf/?number="+number, nil))
	if code != http.StatusOK || !strings.HasPrefix(pdf, "%PDF-") || !strings.Contains(pdf, "Register Hill School") || !strings.Contains(pdf, number) {
		t.Fatalf("pdf: %d %.200q", code, pdf)
	}
	if code, _ := w.Raw(admin, httptest.NewRequest(http.MethodGet, contractsPath+"pdf/?number=CON-1999-0001", nil)); code != http.StatusNotFound {
		t.Errorf("an unknown contract: %d", code)
	}
	student := w.Person("student", "", 0)
	if code, _ := w.Raw(student, httptest.NewRequest(http.MethodGet, contractsPath+"pdf/?number="+number, nil)); code != http.StatusForbidden {
		t.Errorf("a student downloads the register: %d", code)
	}
}

func TestTheRegisterListsNewContractsFirstThenSignedOnesThenThePipeline(t *testing.T) {
	w := world(t)
	admin := w.Person("admin", "", 0)
	cleanContracts(t, w, admin)
	draft := draftContract(t, w, admin, schoolPlan("2028-01-01"))["number"].(string)
	older := signed(t, w, admin, schoolPlan("2027-01-01"))
	newer := signed(t, w, admin, schoolPlan("2026-01-01"))
	// Stored together, as the design's sample is.
	if _, err := w.Pool.Exec(t.Context(), `UPDATE maple_contracts SET created_at = now() - interval '1 day' WHERE number = ANY($1)`,
		[]string{draft, older, newer}); err != nil {
		t.Fatal(err)
	}
	listed := func() map[string]int {
		at := map[string]int{}
		for n, x := range contractsPage(t, w, admin)["contracts"].([]any) {
			at[x.(map[string]any)["number"].(string)] = n
		}
		return at
	}
	at := listed()
	if at[newer] >= at[older] || at[older] >= at[draft] {
		t.Errorf("signed by number, newest first, then the pipeline: %s %d, %s %d, %s %d", newer, at[newer], older, at[older], draft, at[draft])
	}
	// A contract drafted since goes on top.
	latest := draftContract(t, w, admin, schoolPlan("2028-01-01"))["number"].(string)
	if at = listed(); at[latest] != 0 {
		t.Errorf("the contract just drafted is at %d", at[latest])
	}
}
