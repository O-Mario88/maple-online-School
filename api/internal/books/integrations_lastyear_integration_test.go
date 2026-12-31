package books_test

import (
	"context"
	"net/http"
	"strconv"
	"testing"
	"time"
)

func TestIntegrationsCountLastYearsSyncsToTheSameDay(t *testing.T) {
	w := world(t)
	school := w.School("Integrations Last Year School")
	admin := w.Person("admin", "admin", school)
	ctx := context.Background()
	today := kampalaNow()
	lastYear := strconv.Itoa(today.Year() - 1)
	clear := func() {
		_, _ = w.Pool.Exec(ctx, `DELETE FROM maple_brought_forward WHERE page = 'integrations' AND measure = 'synced_to_date'`)
	}
	clear()
	t.Cleanup(clear)
	if _, err := w.Pool.Exec(ctx, `INSERT INTO maple_brought_forward (page, measure, period, amount) VALUES ('integrations', 'synced_to_date', $1, 2000000)`, lastYear); err != nil {
		t.Fatalf("seed last year's syncs: %v", err)
	}
	var recorded int64
	if err := w.Pool.QueryRow(ctx, `SELECT COALESCE(sum(deliveries), 0)::bigint FROM maple_integration_traffic
		WHERE outcome <> 'failed' AND day >= make_date($1::int, 1, 1) AND day <= $2::date`, today.Year()-1, today.AddDate(-1, 0, 0).Format(time.DateOnly)).Scan(&recorded); err != nil {
		t.Fatalf("count last year's traffic: %v", err)
	}

	code, body := w.Call(admin, http.MethodGet, integrationsPath, nil)
	if code != http.StatusOK {
		t.Fatalf("admin GET: want 200, got %d", code)
	}
	if got := body["synced_last_year"]; got != float64(2_000_000+recorded) {
		t.Fatalf("synced_last_year = %v, want %d", got, 2_000_000+recorded)
	}
}
