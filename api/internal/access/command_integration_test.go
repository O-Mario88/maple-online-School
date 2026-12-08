package access

import (
	"context"
	"net/http"
	"testing"
	"time"
)

const commandSubscriptionsURL = "/api/v1/command/subscriptions/"

// byName finds one row in a list that holds every payer or plan on Maple.
func byName(body map[string]any, key, name string) map[string]any {
	list, _ := body[key].([]any)
	for _, raw := range list {
		row, _ := raw.(map[string]any)
		if row["name"] == name {
			return row
		}
	}
	return nil
}

func TestMapleSeesEveryPayersStandingAndWhoPaysForEachPlan(t *testing.T) {
	w, _ := newWorld(t)
	ctx := context.Background()
	today := time.Now().In(schoolZone)
	day := func(offset int) string { return today.AddDate(0, 0, offset).Format(time.DateOnly) }

	admin := w.Person("admin", "", 0)
	school := w.School("Subscriptions School")
	trial := w.Person("student", "student", school)
	paid := w.Person("student", "student", school)
	ended := w.Person("student", "student", school)
	for _, row := range []struct {
		user        int64
		start, paid string
		plan, tier  any
	}{
		{trial, day(-3), "", nil, nil},
		{paid, day(-90), day(20), "test-pro", "pro"},
		{ended, day(-60), "", nil, nil},
	} {
		var paidUntil any
		if row.paid != "" {
			paidUntil = row.paid
		}
		if _, err := w.Pool.Exec(ctx, `INSERT INTO access_subscriptions (payer, user_id, trial_start, plan_id, paid_until, tier)
			VALUES ('learner', $1, $2, $3, $4, $5)`, row.user, row.start, row.plan, paidUntil, row.tier); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := w.Pool.Exec(ctx, `INSERT INTO access_subscriptions (payer, school_id, trial_start) VALUES ('school', $1, $2)`, school, day(-1)); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _, _ = w.Pool.Exec(ctx, `DELETE FROM access_subscriptions WHERE school_id = $1`, school) })

	code, body := w.Call(admin, http.MethodGet, commandSubscriptionsURL, nil)
	if code != http.StatusOK {
		t.Fatalf("command subscriptions: %d %v", code, body)
	}
	names := map[int64]string{}
	for _, id := range []int64{trial, paid, ended} {
		var name string
		if err := w.Pool.QueryRow(ctx, `SELECT full_name FROM accounts_user WHERE id = $1`, id).Scan(&name); err != nil {
			t.Fatal(err)
		}
		names[id] = name
	}
	for id, want := range map[int64]map[string]any{
		trial: {"payer": "learner", "phase": "trial", "plan": "", "paid_until": ""},
		paid:  {"payer": "learner", "phase": "paid", "plan": "Pro Study Pass", "paid_until": day(20)},
		ended: {"payer": "learner", "phase": "locked", "plan": ""},
	} {
		row := byName(body, "subscriptions", names[id])
		if row == nil {
			t.Fatalf("%s is missing", names[id])
		}
		for field, v := range want {
			if row[field] != v {
				t.Errorf("%s: %s = %v, want %v", names[id], field, row[field], v)
			}
		}
		if row["trial_ends"] == "" {
			t.Errorf("%s: no free-month end", names[id])
		}
	}
	var schoolName string
	if err := w.Pool.QueryRow(ctx, `SELECT name FROM institutions_institution WHERE id = $1`, school).Scan(&schoolName); err != nil {
		t.Fatal(err)
	}
	if row := byName(body, "subscriptions", schoolName); row == nil || row["payer"] != "school" || row["phase"] != "trial" {
		t.Errorf("the school's free month: %v", row)
	}

	counts, _ := body["counts"].(map[string]any)
	for _, phase := range []string{"trial", "paid", "locked"} {
		if n, _ := counts[phase].(float64); n < 1 {
			t.Errorf("counts.%s = %v, want at least 1", phase, counts[phase])
		}
	}

	pro := byName(body, "plans", "Pro Study Pass")
	if pro == nil || pro["paying"] != float64(1) || pro["monthly_minor"] != float64(90000) || pro["payer"] != "learner" || pro["currency"] != "UGX" {
		t.Errorf("Pro Study Pass: %v", pro)
	}
	if basic := byName(body, "plans", "Basic"); basic == nil || basic["paying"] != float64(0) {
		t.Errorf("Basic: %v", basic)
	}

	if code, _ := w.Call(trial, http.MethodGet, commandSubscriptionsURL, nil); code != http.StatusForbidden {
		t.Errorf("a learner: want 403, got %d", code)
	}
	if code, _ := w.Call(0, http.MethodGet, commandSubscriptionsURL, nil); code != http.StatusUnauthorized {
		t.Errorf("signed out: want 401, got %d", code)
	}
}
