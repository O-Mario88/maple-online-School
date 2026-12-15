package command_test

import (
	"context"
	"net/http"
	"testing"
)

const overviewPath = "/api/v1/command/overview/"

func TestOverviewAuthorizationAndPayload(t *testing.T) {
	w := commandWorld(t)
	school := w.School("Overview Test School")
	admin := w.Person("admin", "admin", school)
	teacher := w.Person("teacher", "teacher", school)

	ctx := context.Background()
	const testMetric = "Test Overview KPI"
	_, err := w.Pool.Exec(ctx, `
		INSERT INTO command_overview_north_star (label, value, delta, from_label, icon, tone, sort_order)
		VALUES ($1, '99.1%', '4%', 'From 95.1%', 'star', 'green', 999)
		ON CONFLICT (label) DO UPDATE SET value = EXCLUDED.value`, testMetric)
	if err != nil {
		t.Fatalf("insert test north_star: %v", err)
	}
	t.Cleanup(func() {
		_, _ = w.Pool.Exec(ctx, `DELETE FROM command_overview_north_star WHERE label = $1`, testMetric)
	})

	// 1. Auth checks
	if code, _ := w.Call(0, http.MethodGet, overviewPath, nil); code != http.StatusUnauthorized {
		t.Fatalf("unauth GET: want 401, got %d", code)
	}
	if code, _ := w.Call(teacher, http.MethodGet, overviewPath, nil); code != http.StatusForbidden {
		t.Fatalf("teacher GET: want 403, got %d", code)
	}

	// 2. Admin GET returns full overview payload including DB rows
	code, body := w.Call(admin, http.MethodGet, overviewPath, nil)
	if code != http.StatusOK {
		t.Fatalf("admin GET: want 200, got %d (%v)", code, body)
	}
	ns, ok := body["north_star"].([]any)
	if !ok {
		t.Fatalf("expected north_star array, got %v", body)
	}
	found := false
	for _, raw := range ns {
		if m, ok := raw.(map[string]any); ok && m["label"] == testMetric {
			found = true
			break
		}
	}
	if !found {
		t.Fatalf("expected inserted metric %q in north_star %v", testMetric, ns)
	}
	for _, field := range []string{"signups", "cohorts", "live", "regions", "gmv", "activity", "periods", "ranges"} {
		if _, exists := body[field]; !exists {
			t.Fatalf("missing field %q in overview response", field)
		}
	}
}
