package books_test

import (
	"context"
	"net/http"
	"regexp"
	"testing"
	"time"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

const contractsPath = "/api/v1/command/contracts/"

var contractNumber = regexp.MustCompile(`^CON-[0-9]{4}-[0-9]{4}$`)

// cleanContracts removes the contracts these admins drafted when the test ends.
func cleanContracts(t *testing.T, w *testkit.World, admins ...int64) {
	t.Cleanup(func() {
		_, _ = w.Pool.Exec(context.Background(), `DELETE FROM maple_contracts WHERE id IN (
			SELECT contract_id FROM maple_contract_events WHERE kind = 'created' AND by_user_id = ANY($1))`, admins)
	})
}

func draftContract(t *testing.T, w *testkit.World, admin int64, body map[string]any) map[string]any {
	t.Helper()
	code, got := w.Call(admin, http.MethodPost, contractsPath, body)
	if code != http.StatusCreated {
		t.Fatalf("draft %v: %d %v", body, code, got)
	}
	return got
}

func onContract(w *testkit.World, admin int64, number, step string, body map[string]any) (int, map[string]any) {
	return w.Call(admin, http.MethodPost, contractsPath+number+"/"+step+"/", body)
}

func schoolPlan(start string) map[string]any {
	return map[string]any{
		"institution": "Test Hill Secondary School", "reference": "SCH-TEST", "type": "School Plan",
		"value_ugx": 240_000_000, "discount_pct": 5, "starts_on": start, "years": 1, "billing": "Termly",
	}
}

func signed(t *testing.T, w *testkit.World, admin int64, body map[string]any) string {
	t.Helper()
	number := draftContract(t, w, admin, body)["number"].(string)
	for range 2 {
		if code, got := onContract(w, admin, number, "advance", nil); code != http.StatusOK {
			t.Fatalf("advance %s: %d %v", number, code, got)
		}
	}
	return number
}

func contractListed(t *testing.T, w *testkit.World, admin int64, number string) (map[string]any, map[string]any) {
	t.Helper()
	code, page := w.Call(admin, http.MethodGet, contractsPath, nil)
	if code != http.StatusOK {
		t.Fatalf("list: %d %v", code, page)
	}
	for _, x := range page["contracts"].([]any) {
		if c := x.(map[string]any); c["number"] == number {
			return c, page
		}
	}
	t.Fatalf("%s is not listed", number)
	return nil, nil
}

func TestOnlyMapleAdminsSeeOrDraftContracts(t *testing.T) {
	w := world(t)
	for _, role := range []string{"student", "teacher", "parent"} {
		someone := w.Person(role, "", 0)
		if code, _ := w.Call(someone, http.MethodGet, contractsPath, nil); code != http.StatusForbidden {
			t.Errorf("a %s reads Maple's contracts: %d", role, code)
		}
		if code, _ := w.Call(someone, http.MethodPost, contractsPath, schoolPlan("2027-01-01")); code != http.StatusForbidden {
			t.Errorf("a %s drafts a contract: %d", role, code)
		}
	}
	if code, _ := w.Call(0, http.MethodGet, contractsPath, nil); code != http.StatusUnauthorized {
		t.Errorf("signed out: %d", code)
	}
}

func TestAContractIsDraftedNegotiatedAndSigned(t *testing.T) {
	w := world(t)
	admin := w.Person("admin", "", 0)
	cleanContracts(t, w, admin)
	year := time.Now().In(time.FixedZone("EAT", 3*60*60)).Format("2006")

	for _, bad := range []map[string]any{
		{"value_ugx": 0}, {"discount_pct": 30}, {"years": 6}, {"starts_on": "next term"}, {"institution": "  "}, {"type": "Barter"}, {"billing": "Weekly"},
	} {
		body := schoolPlan("2027-01-01")
		for k, v := range bad {
			body[k] = v
		}
		if code, _ := w.Call(admin, http.MethodPost, contractsPath, body); code != http.StatusBadRequest {
			t.Errorf("drafting with %v: %d", bad, code)
		}
	}

	c := draftContract(t, w, admin, schoolPlan("2027-01-01"))
	number, _ := c["number"].(string)
	if !contractNumber.MatchString(number) || number[4:8] != year {
		t.Fatalf("number %q is not this year's", number)
	}
	want := map[string]any{"stage": "Draft", "status": "Draft", "ends_on": "2027-12-31", "commission_pct": float64(3),
		"commission_ugx": float64(7_200_000), "acv_ugx": float64(240_000_000), "milestone": "Send proposal"}
	for k, v := range want {
		if c[k] != v {
			t.Errorf("%s = %v, want %v", k, c[k], v)
		}
	}

	code, got := onContract(w, admin, number, "advance", nil)
	if code != http.StatusOK || got["stage"] != "Negotiation" {
		t.Fatalf("sent for negotiation: %d %v", code, got)
	}
	code, got = onContract(w, admin, number, "advance", nil)
	if code != http.StatusOK || got["stage"] != "Signed" || got["status"] != "Active" {
		t.Fatalf("signed: %d %v", code, got)
	}
	if code, _ := onContract(w, admin, number, "advance", nil); code != http.StatusConflict {
		t.Errorf("advancing a signed contract: %d", code)
	}
	if code, _ := onContract(w, admin, "CON-1999-0001", "advance", nil); code != http.StatusNotFound {
		t.Errorf("an unknown contract: %d", code)
	}
	listed, page := contractListed(t, w, admin, number)
	if events := listed["events"].([]any); len(events) != 3 {
		t.Errorf("history has %d entries, want drafted, negotiation and signed: %v", len(events), events)
	}
	if f := page["figures"].(map[string]any); f["active"].(float64) < 1 || f["acv_ugx"].(float64) < 240_000_000 {
		t.Errorf("the figures leave out the signed contract: %v", f)
	}

	service := schoolPlan("2027-01-01")
	service["type"] = "Service"
	if c := draftContract(t, w, admin, service); c["commission_pct"] != float64(4) {
		t.Errorf("a service contract's commission is %v%%, want 4%%", c["commission_pct"])
	}
}

func TestADiscountAboveFifteenPercentNeedsApproval(t *testing.T) {
	w := world(t)
	admin := w.Person("admin", "", 0)
	cleanContracts(t, w, admin)

	big := schoolPlan("2027-01-01")
	big["discount_pct"] = 20
	if code, _ := w.Call(admin, http.MethodPost, contractsPath, big); code != http.StatusConflict {
		t.Errorf("a 20%% discount without approval: %d", code)
	}
	number := draftContract(t, w, admin, schoolPlan("2027-01-01"))["number"].(string)
	if code, _ := onContract(w, admin, number, "discount", map[string]any{"discount_pct": 20, "approved": false}); code != http.StatusConflict {
		t.Errorf("raising the discount to 20%% without approval: %d", code)
	}
	if code, _ := onContract(w, admin, number, "discount", map[string]any{"discount_pct": 26, "approved": true}); code != http.StatusBadRequest {
		t.Errorf("a discount above the 25%% cap: %d", code)
	}
	code, got := onContract(w, admin, number, "discount", map[string]any{"discount_pct": 20, "approved": true})
	if code != http.StatusOK || got["discount_pct"] != float64(20) || got["discount_approved_by"] == "" || got["amended"] != true {
		t.Fatalf("an approved 20%% discount: %d %v", code, got)
	}
	if got["discount_ugx"] != float64(48_000_000) {
		t.Errorf("20%% of 240M a year is %v", got["discount_ugx"])
	}
}

func TestASignedContractIsRenewedOrEnded(t *testing.T) {
	w := world(t)
	admin := w.Person("admin", "", 0)
	cleanContracts(t, w, admin)

	draft := draftContract(t, w, admin, schoolPlan("2027-01-01"))["number"].(string)
	if code, _ := onContract(w, admin, draft, "renew", map[string]any{"years": 1, "uplift_pct": 5}); code != http.StatusConflict {
		t.Errorf("renewing a draft: %d", code)
	}

	number := signed(t, w, admin, schoolPlan("2027-01-01"))
	if code, _ := onContract(w, admin, number, "renew", map[string]any{"years": 4, "uplift_pct": 5}); code != http.StatusBadRequest {
		t.Errorf("renewing for four years: %d", code)
	}
	if code, _ := onContract(w, admin, number, "renew", map[string]any{"years": 1, "uplift_pct": 25}); code != http.StatusBadRequest {
		t.Errorf("a 25%% uplift: %d", code)
	}
	code, got := onContract(w, admin, number, "renew", map[string]any{"years": 2, "uplift_pct": 5})
	if code != http.StatusOK || got["starts_on"] != "2028-01-01" || got["ends_on"] != "2029-12-31" || got["value_ugx"] != float64(504_000_000) {
		t.Fatalf("renewed for two years at 5%%: %d %v", code, got)
	}

	if code, _ := onContract(w, admin, number, "end", map[string]any{"reason": " "}); code != http.StatusBadRequest {
		t.Errorf("ending with no reason: %d", code)
	}
	code, got = onContract(w, admin, number, "end", map[string]any{"reason": "The school merged with another trust"})
	if code != http.StatusOK || got["status"] != "Terminated" || got["end_reason"] != "The school merged with another trust" {
		t.Fatalf("ended: %d %v", code, got)
	}
	if code, _ := onContract(w, admin, number, "renew", map[string]any{"years": 1, "uplift_pct": 0}); code != http.StatusConflict {
		t.Errorf("renewing an ended contract: %d", code)
	}
	if code, _ := onContract(w, admin, draft, "end", map[string]any{"reason": "Never signed"}); code != http.StatusConflict {
		t.Errorf("ending a draft: %d", code)
	}
}

func TestAContractsStatusFollowsTheDaysLeft(t *testing.T) {
	w := world(t)
	admin := w.Person("admin", "", 0)
	cleanContracts(t, w, admin)
	number := signed(t, w, admin, schoolPlan("2027-01-01"))
	_, page := contractListed(t, w, admin, number)
	today, err := time.Parse(time.DateOnly, page["as_of"].(string))
	if err != nil {
		t.Fatalf("as_of: %v", err)
	}

	for days, want := range map[int]string{20: "Expiring", 60: "Renewal Due", 200: "Active", -1: "Expired"} {
		end := today.AddDate(0, 0, days)
		if _, err := w.Pool.Exec(context.Background(), `UPDATE maple_contracts SET starts_on = $2::date - 400, ends_on = $2 WHERE number = $1`, number, end); err != nil {
			t.Fatal(err)
		}
		if c, _ := contractListed(t, w, admin, number); c["status"] != want {
			t.Errorf("%d days left: %v, want %s", days, c["status"], want)
		}
	}
}
