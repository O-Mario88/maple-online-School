package books_test

import (
	"context"
	"fmt"
	"net/http"
	"testing"

	"github.com/jackc/pgx/v5"
)

const auditPath = "/api/v1/command/audit/"

// Maple's admins see the open audit exceptions and the latest run, and resolve an exception with a note, once
// (audit spec, Tier 1). While a P1 blocker is open, Treasury shows payouts frozen.
func TestMaplesAdminsResolveAuditExceptionsWithANote(t *testing.T) {
	w, _, _ := payWorld(t)
	admin := w.Person("admin", "", 0)
	ctx := context.Background()
	var exception int64
	err := w.Pool.QueryRow(ctx, `WITH run AS (
			INSERT INTO audit_runs (audit_tier, fiscal_year, day, status, ledger_head_seq, ledger_head_hash)
			VALUES ('AUTO_DAILY', 'FY2299-00', '2299-12-30', 'FAILED_P1_BLOCKER', 0, repeat('0', 64)) RETURNING id)
		INSERT INTO audit_exceptions (audit_run_id, rule_code, severity, variance_ugx, details_json)
		SELECT id, 'TEST_API_BLOCKER', 'P1_BLOCKER', 7000, '{"entries": 1}' FROM run RETURNING id`).Scan(&exception)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		_ = pgx.BeginFunc(ctx, w.Pool, func(tx pgx.Tx) error {
			_, _ = tx.Exec(ctx, `SELECT set_config('maple.ledger_purge', 'on', true)`)
			_, err := tx.Exec(ctx, `DELETE FROM audit_runs WHERE day = '2299-12-30'`)
			return err
		})
	})

	status, body := w.Call(admin, http.MethodGet, auditPath, nil)
	if status != http.StatusOK {
		t.Fatalf("the audit: %d %v", status, body)
	}
	open, _ := body["exceptions"].([]any)
	var found map[string]any
	for _, x := range open {
		if m := x.(map[string]any); m["rule"] == "TEST_API_BLOCKER" {
			found = m
		}
	}
	if found == nil || found["severity"] != "P1_BLOCKER" || found["variance"] != float64(7000) {
		t.Fatalf("the open exception is listed: %v", open)
	}
	if body["payouts_frozen"] != true {
		t.Error("an open blocker freezes payouts")
	}

	resolve := fmt.Sprintf("%sexceptions/%d/resolve/", auditPath, exception)
	if status, _ := w.Call(admin, http.MethodPost, resolve, map[string]string{"note": " "}); status != http.StatusBadRequest {
		t.Errorf("a resolution needs a note: %d", status)
	}
	if status, body := w.Call(admin, http.MethodPost, resolve, map[string]string{"note": "Reposted to the right stream"}); status != http.StatusOK {
		t.Fatalf("resolve: %d %v", status, body)
	}
	if status, _ := w.Call(admin, http.MethodPost, resolve, map[string]string{"note": "again"}); status != http.StatusConflict {
		t.Errorf("an exception is resolved once: %d", status)
	}
	if status, _ := w.Call(admin, http.MethodPost, auditPath+"exceptions/999999999/resolve/", map[string]string{"note": "none"}); status != http.StatusNotFound {
		t.Errorf("an unknown exception: %d", status)
	}

	teacher := w.Person("teacher", "", 0)
	if status, _ := w.Call(teacher, http.MethodGet, auditPath, nil); status != http.StatusForbidden {
		t.Errorf("only Maple's admins see the audit: %d", status)
	}
}
