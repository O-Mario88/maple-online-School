package books_test

import (
	"context"
	"net/http"
	"strings"
	"testing"
)

const integrationsPath = "/api/v1/command/integrations/"

func TestIntegrationsAuthorizationOptionCSyncRotateAndExceptions(t *testing.T) {
	w := world(t)
	school := w.School("Integrations Test School")
	admin := w.Person("admin", "admin", school)
	teacher := w.Person("teacher", "teacher", school)

	ctx := context.Background()
	const testInt = "INT-T91"
	const testEx = "EX-T91"
	_, err := w.Pool.Exec(ctx, `
		INSERT INTO maple_integration_config
			(id, synced_ytd, banks_count, gateways_count, exports_count, webhooks_count, exceptions_total, imports_ok, imports_warnings, imports_failed, sync_schedule)
		VALUES (1, 10000, 1, 1, 1, 2, 1, 100, 2, 1, '15 minutes')
		ON CONFLICT (id) DO NOTHING`)
	if err != nil {
		t.Fatalf("seed integration config: %v", err)
	}
	_, err = w.Pool.Exec(ctx, `
		INSERT INTO maple_integrations (ref_id, sort_order, name, integration_type, badge, color, status, last_sync, today_count, secret_masked, last_rotated)
		VALUES ($1, 901, 'TestBank (UG)', 'Bank Feed', 'TB', '#1E6BFF', 'Connected', 'Oct 31, 2026, 10:00 AM', 10, '••••••••2201', '2026-06-01')
		ON CONFLICT (ref_id) DO UPDATE SET status = 'Connected', secret_masked = '••••••••2201'`, testInt)
	if err != nil {
		t.Fatalf("seed test integration: %v", err)
	}
	_, err = w.Pool.Exec(ctx, `
		INSERT INTO maple_integration_exceptions (ref_id, sort_order, raised_at, source, issue, status, attempts, log_entries)
		VALUES ($1, 901, 'Oct 31, 2026, 09:52 AM', 'TestBank', 'Unmatched deposit', 'Open', 1, '[]'::jsonb)
		ON CONFLICT (ref_id) DO UPDATE SET status = 'Open', attempts = 1, log_entries = '[]'::jsonb`, testEx)
	if err != nil {
		t.Fatalf("seed test exception: %v", err)
	}
	t.Cleanup(func() {
		_, _ = w.Pool.Exec(ctx, `DELETE FROM maple_integrations WHERE ref_id = $1 OR name = 'Centenary Bank Test'`, testInt)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM maple_integration_exceptions WHERE ref_id = $1`, testEx)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM maple_integration_seen_refs WHERE provider_ref LIKE 'testbank:%'`)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM maple_integration_sync_log WHERE integration_name = 'TestBank (UG)'`)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM maple_integration_audit WHERE entry LIKE '%TestBank%' OR entry LIKE '%Centenary Bank Test%' OR entry LIKE '%EX-T91%'`)
	})

	if code, _ := w.Call(0, http.MethodGet, integrationsPath, nil); code != http.StatusUnauthorized {
		t.Fatalf("unauth GET: want 401, got %d", code)
	}
	if code, _ := w.Call(teacher, http.MethodGet, integrationsPath, nil); code != http.StatusForbidden {
		t.Fatalf("teacher GET: want 403, got %d", code)
	}
	if code, body := w.Call(admin, http.MethodGet, integrationsPath, nil); code != http.StatusOK {
		t.Fatalf("admin GET: want 200, got %d %v", code, body)
	}

	// Option C rejects school feeds
	if code, _ := w.Call(admin, http.MethodPost, integrationsPath, map[string]any{
		"name": "School Bank", "type": "Bank Feed", "entity": "school", "secret": "secret_1234567890",
	}); code != http.StatusBadRequest {
		t.Fatalf("school feed Option C: want 400, got %d", code)
	}

	// Create corporate integration masks secret
	code, body := w.Call(admin, http.MethodPost, integrationsPath, map[string]any{
		"name": "Centenary Bank Test", "type": "Bank Feed", "entity": "corporate", "secret": "cent_live_secret_9876",
	})
	if code != http.StatusCreated {
		t.Fatalf("create corporate integration: want 201, got %d %v", code, body)
	}
	created := body["integration"].(map[string]any)
	if sec, _ := created["secret"].(string); !strings.HasSuffix(sec, "9876") || strings.Contains(sec, "cent_live") {
		t.Fatalf("secret must be masked, got %q", sec)
	}

	// Manual sync is idempotent on second run
	code, body = w.Call(admin, http.MethodPost, integrationsPath+"sync/", map[string]any{"ref_id": testInt})
	if code != http.StatusOK || body["accepted"].(float64) < 1 {
		t.Fatalf("first sync: want accepted >= 1, got %d %v", code, body)
	}
	code, body = w.Call(admin, http.MethodPost, integrationsPath+"sync/", map[string]any{"ref_id": testInt})
	if code != http.StatusOK || body["accepted"].(float64) != 0 || body["duplicates"].(float64) < 1 {
		t.Fatalf("second sync should skip duplicates: got %d %v", code, body)
	}

	// Pause, resume, rotate credential
	if code, _ := w.Call(admin, http.MethodPost, integrationsPath+testInt+"/status/", map[string]any{"status": "Paused"}); code != http.StatusOK {
		t.Fatalf("pause: want 200, got %d", code)
	}
	if code, _ := w.Call(admin, http.MethodPost, integrationsPath+testInt+"/status/", map[string]any{"status": "Connected"}); code != http.StatusOK {
		t.Fatalf("resume: want 200, got %d", code)
	}
	if code, _ := w.Call(admin, http.MethodPost, integrationsPath+testInt+"/rotate/", nil); code != http.StatusOK {
		t.Fatalf("rotate: want 200, got %d", code)
	}

	// Exception retry + resolve (requires note)
	if code, _ := w.Call(admin, http.MethodPost, integrationsPath+"exceptions/"+testEx+"/action/", map[string]any{"action": "retry"}); code != http.StatusOK {
		t.Fatalf("retry exception: want 200, got %d", code)
	}
	if code, _ := w.Call(admin, http.MethodPost, integrationsPath+"exceptions/"+testEx+"/action/", map[string]any{"action": "resolve", "note": ""}); code != http.StatusBadRequest {
		t.Fatalf("resolve without note: want 400, got %d", code)
	}
	if code, _ := w.Call(admin, http.MethodPost, integrationsPath+"exceptions/"+testEx+"/action/", map[string]any{"action": "resolve", "note": "Matched to deposit"}); code != http.StatusOK {
		t.Fatalf("resolve exception: want 200, got %d", code)
	}

	// Schedule + Health check
	if code, _ := w.Call(admin, http.MethodPut, integrationsPath+"schedule/", map[string]any{"every": "5 minutes"}); code != http.StatusOK {
		t.Fatalf("update schedule: want 200, got %d", code)
	}
	if code, body := w.Call(admin, http.MethodPost, integrationsPath+"health/", nil); code != http.StatusOK || body["summary"] == "" {
		t.Fatalf("health check: want 200 with summary, got %d %v", code, body)
	}
}
