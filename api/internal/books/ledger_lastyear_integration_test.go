package books_test

import (
	"context"
	"net/http"
	"testing"
)

func TestGeneralLedgerCarriesLastYearsStatementFigures(t *testing.T) {
	w := world(t)
	school := w.School("GL Last Year School")
	admin := w.Person("admin", "admin", school)
	ctx := context.Background()
	clear := func() {
		_, _ = w.Pool.Exec(ctx, `DELETE FROM maple_brought_forward WHERE page = 'ledger' AND measure LIKE 'previous:%'`)
	}
	clear()
	t.Cleanup(clear)

	code, body := w.Call(admin, http.MethodGet, accountingPath, nil)
	if code != http.StatusOK {
		t.Fatalf("admin GET: want 200, got %d", code)
	}
	if got := body["last_year"]; got == nil {
		t.Fatalf("last_year missing without figures: %v", body)
	}

	want := map[string]int64{"assets": 4_100_000_000, "revenue": 2_900_000_000, "expenses": 2_100_000_000, "surplus": 800_000_000}
	for m, v := range want {
		if _, err := w.Pool.Exec(ctx, `INSERT INTO maple_brought_forward (page, measure, period, amount) VALUES ('ledger', $1, 'all', $2)`, "previous:"+m, v); err != nil {
			t.Fatalf("seed previous %s: %v", m, err)
		}
	}
	_, body = w.Call(admin, http.MethodGet, accountingPath, nil)
	ly, _ := body["last_year"].(map[string]any)
	for k, v := range want {
		if ly[k] != float64(v) {
			t.Errorf("last_year.%s = %v, want %v", k, ly[k], v)
		}
	}
}
