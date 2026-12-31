package learnerlesson

import (
	"context"
	"fmt"
	"net/http"
	"strings"
	"testing"
)

// The server holds a recorded lesson back once the free month and the month's free lessons are used (audit A62).
func TestALessonNeedsAPlanOnceTheFreeOnesAreUsed(t *testing.T) {
	v := newLessonWorld(t)
	t.Cleanup(func() {
		_, _ = v.w.Pool.Exec(context.Background(), `DELETE FROM access_subscriptions WHERE user_id = $1`, v.learner)
	})
	open := func() (int, map[string]any) {
		return v.w.Call(v.learner, http.MethodGet, fmt.Sprintf("%s?id=%d", pathLesson, v.lesson), nil)
	}
	opened := func() int64 {
		return v.scalar(`SELECT count(*) FROM access_free_opens WHERE user_id = $1`, v.learner)
	}
	if code, body := open(); code != http.StatusOK || opened() != 0 {
		t.Fatalf("in the free month every lesson opens and none is counted: %d %v", code, body)
	}

	v.exec(`UPDATE accounts_user SET date_joined = now() - interval '3 months' WHERE id = $1`, v.learner)
	for range 2 {
		if code, body := open(); code != http.StatusOK || opened() != 1 {
			t.Fatalf("one of the month's free lessons, counted once: %d %v", code, body)
		}
	}

	v.exec(`UPDATE access_free_opens SET item = 'other' WHERE user_id = $1`, v.learner)
	v.exec(`INSERT INTO access_free_opens (user_id, month, kind, item) SELECT $1, month, 'lesson', 'other-' || n FROM access_free_opens, generate_series(1, 4) n WHERE user_id = $1`, v.learner)
	code, body := open()
	if code != http.StatusPaymentRequired || body["code"] != "plan_needed" || !strings.Contains(fmt.Sprint(body["detail"]), "5 free lessons") || body["recording"] != nil {
		t.Errorf("with the month's lessons used: %d %v", code, body)
	}
	v.exec(`INSERT INTO access_subscriptions (payer, user_id, trial_start, paid_until, tier) VALUES ('learner', $1, current_date - 90, current_date + 30, 'basic')`, v.learner)
	if code, body := open(); code != http.StatusOK {
		t.Errorf("on a plan: %d %v", code, body)
	}
}
