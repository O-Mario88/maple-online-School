package account

import (
	"context"
	"net/http"
	"testing"
)

func TestSidebarNavigationAuthAndPersistence(t *testing.T) {
	w := accountWorld(t)
	ctx := context.Background()

	school := w.School("Kampala Hill School")
	admin := w.Person("admin", "", 0)
	head := w.Person("institution", "headteacher", school)
	learner := w.Person("student", "student", school)

	// Unauthenticated requests are rejected.
	code, _ := w.Call(0, http.MethodGet, "/api/v1/navigation/sidebar/command/", nil)
	if code != http.StatusUnauthorized {
		t.Fatalf("unauthenticated command sidebar GET: want 401, got %d", code)
	}

	// Non-admin cannot read or update Platform Admin (command) sidebar state.
	code, _ = w.Call(head, http.MethodGet, "/api/v1/navigation/sidebar/command/", nil)
	if code != http.StatusForbidden {
		t.Fatalf("institution user on command sidebar GET: want 403, got %d", code)
	}
	code, _ = w.Call(learner, http.MethodPut, "/api/v1/navigation/sidebar/school/", map[string]any{
		"collapsed":       true,
		"expanded_groups": []string{"academics"},
	})
	if code != http.StatusForbidden {
		t.Fatalf("learner on school sidebar PUT: want 403, got %d", code)
	}

	// Invalid scope and unknown groups return 400.
	code, _ = w.Call(admin, http.MethodGet, "/api/v1/navigation/sidebar/unknown/", nil)
	if code != http.StatusBadRequest {
		t.Fatalf("invalid scope: want 400, got %d", code)
	}
	code, _ = w.Call(admin, http.MethodPut, "/api/v1/navigation/sidebar/command/", map[string]any{
		"collapsed":       false,
		"expanded_groups": []string{"not-a-real-group"},
	})
	if code != http.StatusBadRequest {
		t.Fatalf("invalid group id: want 400, got %d", code)
	}

	// Command sidebar starts with unavailable health when ops tables are empty, and default prefs.
	code, res := w.Call(admin, http.MethodGet, "/api/v1/navigation/sidebar/command/", nil)
	if code != http.StatusOK {
		t.Fatalf("admin command sidebar GET: want 200, got %d (%v)", code, res)
	}
	if res["collapsed"] != false {
		t.Fatalf("default collapsed = %v, want false", res["collapsed"])
	}
	health, _ := res["health"].(map[string]any)
	if health == nil || health["status"] != "unavailable" {
		t.Fatalf("empty DB health = %v, want status=unavailable", health)
	}

	// Seed healthy ops reading -> status becomes healthy.
	if _, err := w.Pool.Exec(ctx, `
		INSERT INTO command_ops_readings (measure, value, read_at)
		VALUES ('error_rate', 0.12, now())
	`); err != nil {
		t.Fatal(err)
	}
	code, res = w.Call(admin, http.MethodGet, "/api/v1/navigation/sidebar/command/", nil)
	if code != http.StatusOK {
		t.Fatalf("command sidebar GET after reading: %d %v", code, res)
	}
	health, _ = res["health"].(map[string]any)
	if health["status"] != "healthy" {
		t.Fatalf("healthy reading status = %v, want healthy", health)
	}

	// Add an open critical incident -> status becomes degraded with open/critical counts.
	if _, err := w.Pool.Exec(ctx, `
		INSERT INTO command_ops_incidents (ref, position, severity, title, service, started_at, status)
		VALUES ('INC-9001', 1, 'Critical', 'LiveKit EU gateway drop', 'livekit', now(), 'Investigating')
	`); err != nil {
		t.Fatal(err)
	}
	code, res = w.Call(admin, http.MethodGet, "/api/v1/navigation/sidebar/command/", nil)
	if code != http.StatusOK {
		t.Fatalf("command sidebar GET after incident: %d %v", code, res)
	}
	health, _ = res["health"].(map[string]any)
	if health["status"] != "degraded" || health["critical_incidents"] != float64(1) {
		t.Fatalf("degraded incident health = %v, want degraded + 1 critical", health)
	}

	// Persist Platform Admin sidebar preferences and read them back.
	code, saved := w.Call(admin, http.MethodPut, "/api/v1/navigation/sidebar/command/", map[string]any{
		"collapsed":       true,
		"expanded_groups": []string{"finance", "security", "finance"},
	})
	if code != http.StatusOK {
		t.Fatalf("command sidebar PUT: want 200, got %d (%v)", code, saved)
	}
	if saved["collapsed"] != true {
		t.Fatalf("saved collapsed = %v, want true", saved["collapsed"])
	}
	groups, _ := saved["expanded_groups"].([]any)
	if len(groups) != 2 || groups[0] != "finance" || groups[1] != "security" {
		t.Fatalf("saved expanded_groups = %v, want [finance security]", groups)
	}

	// Persist School Admin sidebar preferences and verify real school context isolation.
	code, sResp := w.Call(head, http.MethodPut, "/api/v1/navigation/sidebar/school/", map[string]any{
		"collapsed":       false,
		"expanded_groups": []string{"academics", "accounting"},
	})
	if code != http.StatusOK {
		t.Fatalf("school sidebar PUT: want 200, got %d (%v)", code, sResp)
	}
	var schoolName string
	if err := w.Pool.QueryRow(ctx, `SELECT name FROM institutions_institution WHERE id = $1`, school).Scan(&schoolName); err != nil {
		t.Fatal(err)
	}
	schoolCtx, _ := sResp["school_context"].(map[string]any)
	if schoolCtx == nil || schoolCtx["school_name"] != schoolName || schoolCtx["role"] != "headteacher" {
		t.Fatalf("school_context = %v, want %s / headteacher", schoolCtx, schoolName)
	}

	// Verify reloading via GET returns the persisted preferences from PostgreSQL.
	code, reloaded := w.Call(head, http.MethodGet, "/api/v1/navigation/sidebar/school/", nil)
	if code != http.StatusOK {
		t.Fatalf("school sidebar GET: want 200, got %d (%v)", code, reloaded)
	}
	reloadedGroups, _ := reloaded["expanded_groups"].([]any)
	if len(reloadedGroups) != 2 || reloadedGroups[0] != "academics" || reloadedGroups[1] != "accounting" {
		t.Fatalf("reloaded school expanded_groups = %v, want [academics accounting]", reloadedGroups)
	}
}
