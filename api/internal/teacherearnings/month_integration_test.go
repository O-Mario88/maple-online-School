package teacherearnings

import (
	"context"
	"net/http"
	"testing"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

// The page opens at the newest month with earnings and counts what is brought forward from before Maple held the
// teacher's records: earlier months by kind, earnings before those months, and what was paid out before.
func TestEarningsOpenAtTheNewestMonthWithItsHistoryBroughtForward(t *testing.T) {
	w := testkit.New(t)
	r := chi.NewRouter()
	NewHandler(w.Pool, w.Auth.RequireUser).Mount(r)
	w.Router = r
	teacher := w.Person("teacher", "", 0)
	ctx := context.Background()
	t.Cleanup(func() {
		_, _ = w.Pool.Exec(ctx, `DELETE FROM teacher_payout_requests WHERE teacher_id = $1`, teacher)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM teacher_earning_records WHERE teacher_id = $1`, teacher)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM teacher_brought_forward WHERE teacher_id = $1`, teacher)
	})
	exec := func(sql string, args ...any) {
		t.Helper()
		if _, err := w.Pool.Exec(ctx, sql, args...); err != nil {
			t.Fatal(err)
		}
	}
	exec(`INSERT INTO teacher_earning_records (teacher_id, source_type, description, student_count, amount_minor, status, earned_at) VALUES
		($1, 'byos_class', 'Algebra (1-on-1)', 1, 100000, 'completed', '2026-10-28 12:00+03'),
		($1, 'marketplace_class', 'Exam Prep', 8, 400000, 'in_escrow', '2026-10-25 12:00+03'),
		($1, 'resource_sale', 'Revision Notes', 0, 50000, 'completed', '2026-10-20 12:00+03')`, teacher)
	exec(`INSERT INTO teacher_brought_forward (teacher_id, measure, period, amount) VALUES
		($1, 'earned:byos_class', '2026-10', 900000),
		($1, 'earned:marketplace_class', '2026-10', 1000000),
		($1, 'earned:byos_class', '2026-09', 1500000),
		($1, 'earned:marketplace_class', '2026-09', 500000),
		($1, 'earned:byos_class', '2026-04', 700000),
		($1, 'earned', 'all', 3000000),
		($1, 'paid_out', 'all', 4000000),
		($1, 'resources_sold', '2026-10', 4),
		($1, 'resources_sold', '2026-09', 9)`, teacher)
	exec(`INSERT INTO teacher_payout_requests (teacher_id, provider, destination, amount_minor, status, reference, created_at)
		VALUES ($1, 'mtn', '+256 772 123 456', 1500000, 'completed', 'PAY-T-1', '2026-11-04 10:00+03')`, teacher)
	bringForward(t, w, teacher)

	code, dash := w.Call(teacher, http.MethodGet, "/api/v1/teacher/earnings/", nil)
	if code != http.StatusOK {
		t.Fatalf("get: %d %v", code, dash)
	}
	sum := dash["summary"].(map[string]any)
	if dash["range"] != "month" || dash["month"] != "2026-10" || sum["period_label"] != "Oct 1, 2026 – Oct 31, 2026" {
		t.Errorf("period: %v %v %v", dash["range"], dash["month"], sum["period_label"])
	}
	// October: 2,450,000 (records 550,000 + 1,900,000 brought forward) against September's 2,000,000.
	want := map[string]float64{
		"total_minor": 2450000, "byos_minor": 1000000, "marketplace_minor": 1400000, "resources_minor": 50000,
		"growth_pct": 22, "escrow_minor": 400000, "escrow_count": 1,
		// Everything earned: the records, the months brought forward and the earnings before them.
		"lifetime_minor": 550000 + 1900000 + 2000000 + 700000 + 3000000,
		// Paid: the payout recorded and what was paid before the records.
		"withdrawn_minor": 5500000,
		// Owed: completed 150,000 + brought forward 7,600,000, less 5,500,000 paid.
		"unlocked_minor": 2250000,
		// Resources sold in October: the one recorded and four brought forward.
		"resources_sold": 5,
	}
	for k, v := range want {
		if sum[k] != v {
			t.Errorf("%s = %v, want %v", k, sum[k], v)
		}
	}
	bars := dash["monthly_bars"].([]any)
	if len(bars) != 6 || bars[0].(map[string]any)["label"] != "May 2026" || bars[5].(map[string]any)["label"] != "Oct 2026" {
		t.Fatalf("bars: %v", bars)
	}
	if sep := bars[4].(map[string]any); sep["byos_minor"] != float64(1500000) || sep["marketplace_minor"] != float64(500000) {
		t.Errorf("September's bar: %v", sep)
	}
	if oct := bars[5].(map[string]any); oct["byos_minor"] != float64(1000000) || oct["marketplace_minor"] != float64(1450000) {
		t.Errorf("October's bar takes resources with the marketplace: %v", oct)
	}
	if txs := dash["transactions"].([]any); len(txs) != 3 {
		t.Errorf("October's transactions: %d", len(txs))
	}

	// Another month is chosen by its key; one before the history has nothing and no growth.
	_, sep := w.Call(teacher, http.MethodGet, "/api/v1/teacher/earnings/?month=2026-09", nil)
	if s := sep["summary"].(map[string]any); s["total_minor"] != float64(2000000) || s["period_label"] != "Sep 1, 2026 – Sep 30, 2026" {
		t.Errorf("September: %v", s)
	}
	_, jan := w.Call(teacher, http.MethodGet, "/api/v1/teacher/earnings/?month=2026-01", nil)
	if s := jan["summary"].(map[string]any); s["total_minor"] != float64(0) || s["growth_pct"] != float64(0) {
		t.Errorf("January: %v", s)
	}
	if code, _ := w.Call(teacher, http.MethodGet, "/api/v1/teacher/earnings/?month=2026-13", nil); code != http.StatusBadRequest {
		t.Errorf("a month that isn't one: %d", code)
	}

	// Maple Command sees the same: earned and paid out include what was brought forward.
	admin := w.Person("admin", "", 0)
	_, body := w.Call(admin, http.MethodGet, commandPayoutsURL, nil)
	row := rowFor(body, "teachers", teacher)
	if row == nil {
		t.Fatalf("the teacher is missing from Maple Command: %v", body["teachers"])
	}
	for field, want := range map[string]float64{"earned_minor": 150000 + 7600000, "escrow_minor": 400000, "paid_out_minor": 5500000, "owed_minor": 2250000} {
		if row[field] != want {
			t.Errorf("Command %s = %v, want %v", field, row[field], want)
		}
	}
}
