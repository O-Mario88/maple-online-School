package family

import (
	"context"
	"net/http"
	"regexp"
	"strings"
	"testing"
	"time"
)

const claimURL = "/api/v1/family/claim-codes/"

var codeShape = regexp.MustCompile(`^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$`)

func (f families) issue(t *testing.T, by, student int64) string {
	t.Helper()
	code, body := f.w.Call(by, http.MethodPost, claimURL, map[string]any{"student": student})
	if code != http.StatusCreated {
		t.Fatalf("issue: %d %v", code, body)
	}
	return body["code"].(string)
}

// inClass puts the learner in a class at their school and returns the class level's name.
func (f families) inClass(t *testing.T) string {
	t.Helper()
	ctx := context.Background()
	var level int64
	var name string
	if err := f.w.Pool.QueryRow(ctx, `SELECT id, name FROM curriculum_classlevel ORDER BY id LIMIT 1`).Scan(&level, &name); err != nil {
		t.Skip("no class levels in this database")
	}
	var class int64
	if err := f.w.Pool.QueryRow(ctx, `INSERT INTO classes_class (title, visibility, is_published, created_at, class_level_id, institution_id, teacher_id)
		VALUES ('Claim Maths', 'institution', true, now(), $1, $2, $3) RETURNING id`, level, f.school, f.teacher).Scan(&class); err != nil {
		t.Fatal(err)
	}
	if _, err := f.w.Pool.Exec(ctx, `INSERT INTO classes_classenrollment (status, enrolled_at, enrolled_class_id, student_id) VALUES ('active', now(), $1, $2)`, class, f.student); err != nil {
		t.Fatal(err)
	}
	return name
}

func TestAdmissionsStaffIssueClaimCodesForTheirLearners(t *testing.T) {
	f := newFamilies(t)

	code, body := f.w.Call(f.registrar, http.MethodPost, claimURL, map[string]any{"student": f.student})
	if code != http.StatusCreated || !codeShape.MatchString(body["code"].(string)) {
		t.Fatalf("the registrar issues a code: %d %v", code, body)
	}
	expires, err := time.Parse(time.RFC3339Nano, body["expires_at"].(string))
	if err != nil || expires.Before(time.Now().Add(29*24*time.Hour)) || expires.After(time.Now().Add(31*24*time.Hour)) {
		t.Errorf("a code lasts 30 days: %v", body["expires_at"])
	}
	var stored []byte
	if err := f.w.Pool.QueryRow(context.Background(), `SELECT code_hash FROM parent_claim_codes WHERE student_id = $1`, f.student).Scan(&stored); err != nil {
		t.Fatal(err)
	}
	if strings.Contains(string(stored), strings.ReplaceAll(body["code"].(string), "-", "")) {
		t.Error("only a hash of the code is stored")
	}

	if code, _ := f.w.Call(f.teacher, http.MethodPost, claimURL, map[string]any{"student": f.student}); code != http.StatusForbidden {
		t.Errorf("a subject teacher: want 403, got %d", code)
	}
	if code, _ := f.w.Call(f.otherHead, http.MethodPost, claimURL, map[string]any{"student": f.student}); code != http.StatusNotFound {
		t.Errorf("another school's head: want 404, got %d", code)
	}
	if code, _ := f.w.Call(f.parent, http.MethodPost, claimURL, map[string]any{"student": f.student}); code != http.StatusNotFound {
		t.Errorf("a parent: want 404, got %d", code)
	}
}

func TestAParentChecksThenClaimsTheirChild(t *testing.T) {
	f := newFamilies(t)
	level := f.inClass(t)
	claim := f.issue(t, f.registrar, f.student)
	typed := strings.ToLower(strings.ReplaceAll(claim, "-", " "))

	code, who := f.w.Call(f.outsiderParent, http.MethodPost, claimURL+"check/", map[string]any{"code": typed})
	if code != http.StatusOK || who["learner"] == "" || !strings.HasPrefix(who["school"].(string), "Family School") || who["class_level"] != level {
		t.Fatalf("the parent sees who the code is for, however they type it: %d %v", code, who)
	}
	if code, _ := f.w.Call(f.student, http.MethodPost, claimURL+"check/", map[string]any{"code": claim}); code != http.StatusForbidden {
		t.Errorf("only parents claim children: want 403, got %d", code)
	}

	code, link := f.w.Call(f.outsiderParent, http.MethodPost, claimURL+"claim/", map[string]any{"code": claim})
	if code != http.StatusOK || link["status"] != "approved" || link["student"].(map[string]any)["id"] != float64(f.student) {
		t.Fatalf("claiming links the child straight away: %d %v", code, link)
	}
	var decidedBy int64
	if err := f.w.Pool.QueryRow(context.Background(), `SELECT decided_by FROM family_link_decisions WHERE link_id = $1`, int64(link["id"].(float64))).Scan(&decidedBy); err != nil || decidedBy != f.registrar {
		t.Errorf("the school's decision is the registrar's who issued the code: %d %v", decidedBy, err)
	}

	// A code works once.
	for _, who := range []int64{f.outsiderParent, f.parent} {
		if code, _ := f.w.Call(who, http.MethodPost, claimURL+"claim/", map[string]any{"code": claim}); code != http.StatusNotFound {
			t.Errorf("a used code: want 404, got %d", code)
		}
	}
}

func TestAClaimApprovesTheParentsPendingLink(t *testing.T) {
	f := newFamilies(t)
	claim := f.issue(t, f.registrar, f.student)

	code, link := f.w.Call(f.parent, http.MethodPost, claimURL+"claim/", map[string]any{"code": claim})
	if code != http.StatusOK || link["id"] != float64(f.link) || link["status"] != "approved" {
		t.Fatalf("the existing link is approved, not duplicated: %d %v", code, link)
	}
	if n := f.approvedChildren(t); n != 1 {
		t.Errorf("one approved child: %d", n)
	}
}

func TestExpiredAndMadeUpCodesAreRefused(t *testing.T) {
	f := newFamilies(t)
	claim := f.issue(t, f.registrar, f.student)
	if _, err := f.w.Pool.Exec(context.Background(), `UPDATE parent_claim_codes SET expires_at = now() - interval '1 minute' WHERE student_id = $1`, f.student); err != nil {
		t.Fatal(err)
	}
	for _, c := range []string{claim, "AAAA-AAAA", "short", ""} {
		if code, _ := f.w.Call(f.outsiderParent, http.MethodPost, claimURL+"check/", map[string]any{"code": c}); code != http.StatusNotFound && code != http.StatusBadRequest {
			t.Errorf("%q: want 404 or 400, got %d", c, code)
		}
	}
}

func TestGuessingCodesIsSlowedDown(t *testing.T) {
	f := newFamilies(t)
	last := 0
	for range claimAttempts + 1 {
		last, _ = f.w.Call(f.outsiderParent, http.MethodPost, claimURL+"check/", map[string]any{"code": "AAAA-AAAA"})
	}
	if last != http.StatusTooManyRequests {
		t.Errorf("after %d tries: want 429, got %d", claimAttempts, last)
	}
}

// A learner who signed up alone waits for a parent or guardian; a parent who claims them is that approval (Edwin,
// 23 Dec 2026: "approved by parents claiming the child should be ok").
func TestAParentWhoClaimsAWaitingLearnerOpensTheirAccount(t *testing.T) {
	f := newFamilies(t)
	ctx := context.Background()
	if _, err := f.w.Pool.Exec(ctx, `UPDATE accounts_user SET guardian_status = 'pending' WHERE id = $1`, f.student); err != nil {
		t.Fatal(err)
	}
	claim := f.issue(t, f.registrar, f.student)
	if code, link := f.w.Call(f.outsiderParent, http.MethodPost, claimURL+"claim/", map[string]any{"code": claim}); code != http.StatusOK {
		t.Fatalf("claim: %d %v", code, link)
	}
	var status string
	if err := f.w.Pool.QueryRow(ctx, `SELECT guardian_status FROM accounts_user WHERE id = $1`, f.student).Scan(&status); err != nil || status != "approved" {
		t.Errorf("the claimed learner no longer waits for a guardian: %q %v", status, err)
	}
}
