package books_test

import (
	"context"
	"net/http"
	"testing"
)

const forecastPath = "/api/v1/command/forecast/"

func TestForecastAuthorizationMutationsAndRuns(t *testing.T) {
	w := world(t)
	school := w.School("Forecast Test School")
	admin := w.Person("admin", "admin", school)
	teacher := w.Person("teacher", "teacher", school)

	ctx := context.Background()
	// Ensure a settings row exists so PUT mutations work even on an unseeded DB; restore original values on cleanup.
	var hadSettings bool
	var origCollected, origRev, origFixed float64
	var origNote string
	err := w.Pool.QueryRow(ctx, `
		SELECT collected_in_month, custom_rev_factor, custom_fixed_factor, custom_note
		FROM maple_forecast_settings WHERE id = 1`).
		Scan(&origCollected, &origRev, &origFixed, &origNote)
	if err == nil {
		hadSettings = true
	} else {
		_, err = w.Pool.Exec(ctx, `
			INSERT INTO maple_forecast_settings (
				id, opening_cash, opening_label, collected_in_month, last_revenue,
				runway_target, reserve_months, liquidity_target,
				last_year_revenue, last_year_expenses
			) VALUES (
				1, 5920400000, 'Opening Cash (Nov 1, 2026)', 0.8, 480000000,
				12, 3, 1.5, 11376000000, 8078880000
			) ON CONFLICT (id) DO NOTHING`)
		if err != nil {
			t.Fatalf("seed test forecast settings: %v", err)
		}
	}
	t.Cleanup(func() {
		_, _ = w.Pool.Exec(ctx, `DELETE FROM maple_forecast_runs WHERE by_user_id = $1`, admin)
		if hadSettings {
			_, _ = w.Pool.Exec(ctx, `
				UPDATE maple_forecast_settings
				SET collected_in_month = $1, custom_rev_factor = $2, custom_fixed_factor = $3, custom_note = $4
				WHERE id = 1`, origCollected, origRev, origFixed, origNote)
		} else {
			_, _ = w.Pool.Exec(ctx, `DELETE FROM maple_forecast_settings WHERE id = 1`)
		}
	})

	// 1. Auth checks
	if code, _ := w.Call(0, http.MethodGet, forecastPath, nil); code != http.StatusUnauthorized {
		t.Fatalf("unauth GET: want 401, got %d", code)
	}
	if code, _ := w.Call(teacher, http.MethodGet, forecastPath, nil); code != http.StatusForbidden {
		t.Fatalf("teacher GET: want 403, got %d", code)
	}
	code, initial := w.Call(admin, http.MethodGet, forecastPath, nil)
	if code != http.StatusOK {
		t.Fatalf("admin GET: want 200, got %d (%v)", code, initial)
	}
	if _, ok := initial["ledger"].(map[string]any); !ok {
		t.Fatalf("expected ledger payload inside forecast response, got %v", initial)
	}
	if _, ok := initial["treasury"].(map[string]any); !ok {
		t.Fatalf("expected treasury payload inside forecast response, got %v", initial)
	}

	// 2. Custom scenario validation and persistence
	if code, _ := w.Call(admin, http.MethodPut, forecastPath+"custom-scenario/", map[string]any{
		"rev_pct":   -60,
		"fixed_pct": 0,
	}); code != http.StatusBadRequest {
		t.Fatalf("invalid rev_pct: want 400, got %d", code)
	}
	code, updated := w.Call(admin, http.MethodPut, forecastPath+"custom-scenario/", map[string]any{
		"rev_pct":   15,
		"fixed_pct": -10,
	})
	if code != http.StatusOK {
		t.Fatalf("update custom scenario: want 200, got %d (%v)", code, updated)
	}
	cs := updated["custom_scenario"].(map[string]any)
	if cs["revenue"] != 1.15 || cs["fixed"] != 0.9 {
		t.Fatalf("unexpected custom_scenario: %v", cs)
	}

	// 3. Cash assumptions validation and persistence
	if code, _ := w.Call(admin, http.MethodPut, forecastPath+"assumptions/", map[string]any{
		"collected_pct": 5,
	}); code != http.StatusBadRequest {
		t.Fatalf("invalid collected_pct: want 400, got %d", code)
	}
	code, assumed := w.Call(admin, http.MethodPut, forecastPath+"assumptions/", map[string]any{
		"collected_pct": 85,
	})
	if code != http.StatusOK {
		t.Fatalf("update assumptions: want 200, got %d (%v)", code, assumed)
	}
	tr := assumed["treasury"].(map[string]any)
	if tr["collected_in_month"] != 0.85 {
		t.Fatalf("expected collected_in_month 0.85, got %v", tr["collected_in_month"])
	}

	// 4. Run forecast validation and persistence
	if code, _ := w.Call(admin, http.MethodPost, forecastPath+"runs/", map[string]any{
		"scenario_key": "unknown",
	}); code != http.StatusBadRequest {
		t.Fatalf("invalid scenario_key: want 400, got %d", code)
	}
	code, ran := w.Call(admin, http.MethodPost, forecastPath+"runs/", map[string]any{
		"scenario_key": "custom",
	})
	if code != http.StatusCreated {
		t.Fatalf("run forecast: want 201, got %d (%v)", code, ran)
	}
	runObj := ran["run"].(map[string]any)
	if runObj["id"] == "" || runObj["scenario_key"] != "custom" {
		t.Fatalf("unexpected forecast run: %v", runObj)
	}
}
