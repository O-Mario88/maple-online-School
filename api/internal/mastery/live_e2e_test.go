package mastery

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os"
	"testing"
	"time"

	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/postgres"
)

// TestLiveEndToEndGoPostgresPython exercises the full live stack:
// Live Go API (:8088) -> Live Postgres (v90) -> Live Python Intelligence Engine (:8092).
// Run with MAPLE_LIVE_E2E=1 and design-api.env sourced.
func TestLiveEndToEndGoPostgresPython(t *testing.T) {
	if os.Getenv("MAPLE_LIVE_E2E") != "1" {
		t.Skip("set MAPLE_LIVE_E2E=1 to run live Go+Postgres+Python E2E verification")
	}
	baseURL := "http://127.0.0.1:8088"
	dbURL := os.Getenv("DATABASE_URL")
	key := []byte(os.Getenv("JWT_SIGNING_KEY"))
	if dbURL == "" || len(key) < 32 {
		t.Fatal("DATABASE_URL and JWT_SIGNING_KEY must be set")
	}

	ctx := context.Background()
	pool, err := postgres.Open(ctx, dbURL)
	if err != nil {
		t.Fatalf("open db: %v", err)
	}
	defer pool.Close()

	issuer := &identity.TokenIssuer{SigningKey: key, AccessTTL: 15 * time.Minute, RefreshTTL: time.Hour}
	tokenFor := func(userID int64, role string) string {
		pair, err := issuer.IssuePair(userID)
		if err != nil {
			t.Fatalf("issue token for %d (%s): %v", userID, role, err)
		}
		return pair.Access
	}

	doJSON := func(method, path, token string, body any) (int, map[string]any) {
		var rdr io.Reader
		if body != nil {
			raw, _ := json.Marshal(body)
			rdr = bytes.NewReader(raw)
		}
		req, err := http.NewRequestWithContext(ctx, method, baseURL+path, rdr)
		if err != nil {
			t.Fatalf("new req: %v", err)
		}
		if token != "" {
			req.Header.Set("Authorization", "Bearer "+token)
		}
		if body != nil {
			req.Header.Set("Content-Type", "application/json")
		}
		resp, err := (&http.Client{Timeout: 8 * time.Second}).Do(req)
		if err != nil {
			t.Fatalf("%s %s failed: %v", method, path, err)
		}
		defer resp.Body.Close()
		raw, _ := io.ReadAll(resp.Body)
		var out map[string]any
		_ = json.Unmarshal(raw, &out)
		return resp.StatusCode, out
	}

	// Seeded users: 1=teacher, 2=parent, 3=institution, 4=admin, 5=student (enrolled in class 1 taught by teacher 1; linked to parent 2 via student_profile 1)
	tokTeacher := tokenFor(1, "teacher")
	tokParent := tokenFor(2, "parent")
	tokInst := tokenFor(3, "institution")
	tokStudent := tokenFor(5, "student")

	// 1. Go + Postgres health
	code, health := doJSON(http.MethodGet, "/api/health/", "", nil)
	if code != 200 || health["status"] != "ok" {
		t.Fatalf("Go health failed: %d %#v", code, health)
	}

	// 2. Learner emits centralized reading event -> 202, mastery_affected=false, persisted in Postgres!
	evID := fmt.Sprintf("e2e-read-%d", time.Now().UnixNano())
	code, evOut := doJSON(http.MethodPost, pathLearningEvents, tokStudent, map[string]any{
		"event_id":    evID,
		"event_type":  "BookCompleted",
		"subject_key": "mathematics",
		"resource_id": "book-p6-math",
		"payload":     map[string]any{"pages": 12},
	})
	if code != http.StatusAccepted || evOut["mastery_affected"] != false {
		t.Fatalf("learning event failed: %d %#v", code, evOut)
	}
	var evCount int
	if err := pool.QueryRow(ctx, `SELECT COUNT(*) FROM learning_activity_events WHERE event_id = $1`, evID).Scan(&evCount); err != nil || evCount != 1 {
		t.Fatalf("expected 1 persisted learning_activity_events row, got count=%d err=%v", evCount, err)
	}

	// 3. Learner fetches live Go -> Postgres -> Python mastery evaluation!
	code, masteryOut := doJSON(http.MethodGet, pathLearnerMastery, tokStudent, nil)
	if code != 200 || masteryOut["analytics_engine"] != "python-live" || masteryOut["analytics_pending"] != false {
		t.Fatalf("live Go->Python learner mastery failed: %d %#v", code, masteryOut)
	}

	// 4. Security: Student blocked (403) from teacher profile, institution analytics, and policy mutation
	for _, tc := range []struct{ m, p string }{
		{http.MethodGet, "/api/v1/teacher/learners/6/intelligence/"},
		{http.MethodGet, pathInstitutionIntelligence},
		{http.MethodPut, pathMasteryPolicies},
	} {
		c, _ := doJSON(tc.m, tc.p, tokStudent, map[string]any{"assignment_weight": 0.4, "exercise_weight": 0.3, "past_paper_weight": 0.3})
		if c != http.StatusForbidden {
			t.Fatalf("security failure: student got %d on %s %s (expected 403)", c, tc.m, tc.p)
		}
	}

	// 5. Teacher accesses authorized learner 5 -> 200 (Python Support Profile), creates intervention -> 201, reassesses -> improvement_demonstrated (+28 pts)!
	code, tIntel := doJSON(http.MethodGet, "/api/v1/teacher/learners/5/intelligence/", tokTeacher, nil)
	if code != 200 || tIntel["private_notes_exposed"] != false {
		t.Fatalf("teacher learner intelligence failed: %d %#v", code, tIntel)
	}
	code, ivCreated := doJSON(http.MethodPost, pathInterventions, tokTeacher, map[string]any{
		"learner_id":           5,
		"subject_key":          "physics",
		"title":                "E2E Physics Motion Support",
		"objective":            "Reach >=75% independent mastery",
		"support_activities":   []string{"Review motion notes", "Complete 10 applied questions"},
		"baseline_mastery_pct": 48.0,
		"parent_summary":       "Extra guided practice assigned for Physics Motion.",
	})
	if code != http.StatusCreated {
		t.Fatalf("create intervention failed: %d %#v", code, ivCreated)
	}
	ivID := int64(ivCreated["id"].(float64))

	code, ivUpdated := doJSON(http.MethodPatch, fmt.Sprintf("/api/v1/interventions/%d/", ivID), tokTeacher, map[string]any{
		"baseline_mastery_pct":     48.0,
		"activities_completed":     2,
		"activities_total":         2,
		"reassessment_mastery_pct": 76.0,
	})
	if code != 200 || ivUpdated["status"] != "improvement_demonstrated" {
		t.Fatalf("intervention reassessment failed: %d %#v", code, ivUpdated)
	}

	// 6. Verified Parent accesses linked child 6 (approved link in parent_portal_parentstudentlink) -> 200 + private encouragement -> 201,
	//    AND unlinked child 20 -> 403!
	code, pIntel := doJSON(http.MethodGet, "/api/v1/parent/children/6/intelligence/", tokParent, nil)
	if code != 200 || pIntel["restricted_answers_shown"] != false || pIntel["private_notes_shown"] != false || pIntel["peer_messages_shown"] != false {
		t.Fatalf("parent linked child intelligence failed: %d %#v", code, pIntel)
	}
	code, _ = doJSON(http.MethodGet, "/api/v1/parent/children/20/intelligence/", tokParent, nil)
	if code != http.StatusForbidden {
		t.Fatalf("expected 403 for unlinked child 20, got %d", code)
	}
	code, encOut := doJSON(http.MethodPost, "/api/v1/parent/children/6/encouragements/", tokParent, map[string]any{
		"message": "Proud of your consistent Physics effort this week!",
	})
	if code != http.StatusCreated || encOut["private"] != true {
		t.Fatalf("parent encouragement failed: %d %#v", code, encOut)
	}

	// 7. Institution accesses school intelligence -> 200 (Python aggregate excluding independent learners)
	code, instOut := doJSON(http.MethodGet, pathInstitutionIntelligence, tokInst, nil)
	if code != 200 {
		t.Fatalf("institution intelligence failed: %d %#v", code, instOut)
	}

	// 8. Outbox dispatch test: enqueue mastery event -> flush to live Python -> verify status='processed' in Postgres!
	outboxID := fmt.Sprintf("e2e-outbox-%d", time.Now().UnixNano())
	code, _ = doJSON(http.MethodPost, pathMasteryEvents, tokStudent, map[string]any{
		"event_id":      outboxID,
		"event_type":    "ExerciseCompleted",
		"assessment_id": "ex-e2e-1",
		"skill_id":      "s3-math-quad",
		"subject_key":   "mathematics",
		"revision":      1,
		"payload":       map[string]any{"questions_presented": 10, "questions_answered": 10, "correct_responses": 10},
	})
	if code != http.StatusAccepted {
		t.Fatalf("outbox enqueue failed: %d", code)
	}
	flushed, err := NewOutboxDispatcher(pool, NewClient("http://127.0.0.1:8092")).FlushOnce(ctx)
	if err != nil || flushed < 1 {
		t.Fatalf("outbox flush failed: flushed=%d err=%v", flushed, err)
	}
	var obStatus string
	if err := pool.QueryRow(ctx, `SELECT status FROM analytics_processing_events WHERE event_id = $1`, outboxID).Scan(&obStatus); err != nil || obStatus != "processed" {
		t.Fatalf("expected outbox status='processed', got %q err=%v", obStatus, err)
	}

	// 9. Verify audit trail recorded allowed & denied accesses in Postgres!
	var auditCount int
	if err := pool.QueryRow(ctx, `SELECT COUNT(*) FROM academic_access_audit_logs`).Scan(&auditCount); err != nil || auditCount < 5 {
		t.Fatalf("expected >=5 audit rows in academic_access_audit_logs, got %d err=%v", auditCount, err)
	}

	// Clean up temporary E2E test rows so design DB stays spotless.
	_, _ = pool.Exec(ctx, `DELETE FROM learning_activity_events WHERE event_id = $1`, evID)
	_, _ = pool.Exec(ctx, `DELETE FROM learning_interventions WHERE id = $1`, ivID)
	_, _ = pool.Exec(ctx, `DELETE FROM analytics_processing_events WHERE event_id = $1`, outboxID)
	_, _ = pool.Exec(ctx, `DELETE FROM parent_encouragements WHERE parent_id = 2 AND learner_id = 6 AND message = 'Proud of your consistent Physics effort this week!'`)
}
