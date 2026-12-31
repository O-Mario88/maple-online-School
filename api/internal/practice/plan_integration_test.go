package practice

import (
	"context"
	"net/http"
	"strconv"
	"testing"
)

func itoa(n int64) string { return strconv.FormatInt(n, 10) }

// The server holds a paper back once the free month and the month's free papers are used (audit A62), and lets a
// learner finish one they started.
func TestAPaperNeedsAPlanOnceTheFreeOnesAreUsed(t *testing.T) {
	p := newPracticeWorld(t)
	t.Cleanup(func() {
		_, _ = p.w.Pool.Exec(context.Background(), `DELETE FROM access_subscriptions WHERE user_id = $1`, p.learner)
	})
	started, fresh := p.paper("test-uce", 2023, 2, true), p.paper("test-uce", 2022, 2, true)
	exec := func(q string) {
		t.Helper()
		if _, err := p.w.Pool.Exec(context.Background(), q, p.learner); err != nil {
			t.Fatal(err)
		}
	}
	half := map[string]any{"answers": map[string]int{"1": 0}, "completed": false}
	if code, body := p.w.Call(p.learner, http.MethodPost, attemptsURL(started), half); code != http.StatusCreated {
		t.Fatalf("in the free month: %d %v", code, body)
	}

	exec(`UPDATE accounts_user SET date_joined = now() - interval '3 months' WHERE id = $1`)
	exec(`INSERT INTO access_free_opens (user_id, month, kind, item) SELECT $1, date_trunc('month', now() AT TIME ZONE 'Africa/Kampala')::date, 'paper', 'other-' || n FROM generate_series(1, 10) n`)
	for _, asked := range []struct {
		method, path string
		body         any
	}{
		{http.MethodGet, listURL + itoa(fresh) + "/", nil},
		{http.MethodPost, listURL + itoa(fresh) + "/mock/", nil},
		{http.MethodPost, listURL + itoa(fresh) + "/answers/", map[string]any{"n": 1, "option": 0}},
		{http.MethodPost, attemptsURL(fresh), half},
	} {
		if code, body := p.w.Call(p.learner, asked.method, asked.path, asked.body); code != http.StatusPaymentRequired || body["code"] != "plan_needed" {
			t.Errorf("%s %s: %d %v", asked.method, asked.path, code, body)
		}
	}
	if code, body := p.w.Call(p.learner, http.MethodPost, attemptsURL(started), map[string]any{"answers": map[string]int{"1": 0, "2": 0}, "completed": true}); code != http.StatusCreated {
		t.Errorf("a paper under way is handed in: %d %v", code, body)
	}
	exec(`INSERT INTO access_subscriptions (payer, user_id, trial_start, paid_until, tier) VALUES ('learner', $1, current_date - 90, current_date + 30, 'basic')`)
	if code, body := p.w.Call(p.learner, http.MethodGet, listURL+itoa(fresh)+"/", nil); code != http.StatusOK {
		t.Errorf("on a plan: %d %v", code, body)
	}
}
