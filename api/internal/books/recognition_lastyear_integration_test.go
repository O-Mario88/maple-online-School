package books_test

import (
	"context"
	"net/http"
	"testing"
)

func TestRevenueRecognitionCarriesLastYearsFigures(t *testing.T) {
	w := world(t)
	school := w.School("Recognition Last Year School")
	admin := w.Person("admin", "admin", school)
	ctx := context.Background()
	clear := func() {
		_, _ = w.Pool.Exec(ctx, `DELETE FROM maple_brought_forward WHERE page = 'recognition' AND measure LIKE 'previous:%'`)
	}
	clear()
	t.Cleanup(clear)

	want := map[string]int64{"cash": 5_155_662_021, "earned": 3_305_533_564}
	for m, v := range want {
		if _, err := w.Pool.Exec(ctx, `INSERT INTO maple_brought_forward (page, measure, period, amount) VALUES ('recognition', $1, 'all', $2)`, "previous:"+m, v); err != nil {
			t.Fatalf("seed previous %s: %v", m, err)
		}
	}
	code, body := w.Call(admin, http.MethodGet, recognitionPath, nil)
	if code != http.StatusOK {
		t.Fatalf("admin GET: want 200, got %d", code)
	}
	ly, _ := body["last_year"].(map[string]any)
	for k, v := range want {
		if ly[k] != float64(v) {
			t.Errorf("last_year.%s = %v, want %v", k, ly[k], v)
		}
	}
}
