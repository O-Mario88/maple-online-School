package books_test

import (
	"context"
	"net/http"
	"testing"
)

const profitabilityPath = "/api/v1/command/profitability/"

func TestProfitabilityAuthorizationAndPayload(t *testing.T) {
	w := world(t)
	school := w.School("Profitability Test School")
	admin := w.Person("admin", "admin", school)
	teacher := w.Person("teacher", "teacher", school)

	ctx := context.Background()
	const testCourse = "Physics Test Subject (Profitability)"
	_, err := w.Pool.Exec(ctx, `
		INSERT INTO maple_profitability_courses (name, learners, revenue, direct_ratio, sort_order)
		VALUES ($1, 1200, 95000000, 0.35, 999)
		ON CONFLICT (name) DO UPDATE SET learners = EXCLUDED.learners, revenue = EXCLUDED.revenue`, testCourse)
	if err != nil {
		t.Fatalf("insert test profitability course: %v", err)
	}
	t.Cleanup(func() {
		_, _ = w.Pool.Exec(ctx, `DELETE FROM maple_profitability_courses WHERE name = $1`, testCourse)
	})

	// 1. Auth checks
	if code, _ := w.Call(0, http.MethodGet, profitabilityPath, nil); code != http.StatusUnauthorized {
		t.Fatalf("unauth GET: want 401, got %d", code)
	}
	if code, _ := w.Call(teacher, http.MethodGet, profitabilityPath, nil); code != http.StatusForbidden {
		t.Fatalf("teacher GET: want 403, got %d", code)
	}

	// 2. Admin GET returns live ledger + profitability tables + server summary
	code, body := w.Call(admin, http.MethodGet, profitabilityPath, nil)
	if code != http.StatusOK {
		t.Fatalf("admin GET: want 200, got %d (%v)", code, body)
	}
	if _, ok := body["ledger"].(map[string]any); !ok {
		t.Fatalf("expected ledger object in response, got %v", body)
	}
	if _, ok := body["learners"].(map[string]any); !ok {
		t.Fatalf("expected learners object in response, got %v", body)
	}
	dims, ok := body["dimensions"].(map[string]any)
	if !ok {
		t.Fatalf("expected dimensions map in response, got %v", body)
	}
	for _, key := range []string{"By Region", "By Curriculum", "By Subscription Plan", "By Channel"} {
		if _, exists := dims[key]; !exists {
			t.Fatalf("expected dimension key %q in %v", key, dims)
		}
	}
	courses, ok := body["courses"].([]any)
	if !ok {
		t.Fatalf("expected courses array in response, got %v", body)
	}
	foundCourse := false
	for _, raw := range courses {
		if m, ok := raw.(map[string]any); ok && m["name"] == testCourse {
			foundCourse = true
			break
		}
	}
	if !foundCourse {
		t.Fatalf("expected inserted course %q in response courses %v", testCourse, courses)
	}
	if _, ok := body["profit_trend"].(map[string]any); !ok {
		t.Fatalf("expected profit_trend object in response, got %v", body)
	}
	if _, ok := body["summary"].(map[string]any); !ok {
		t.Fatalf("expected summary object in response, got %v", body)
	}
}
