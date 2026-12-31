package command_test

import (
	"context"
	"fmt"
	"math/rand/v2"
	"net/http"
	"testing"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

const trustQueuePath = "/api/v1/command/trust-queue/"

// screening adds a screened application for the test and answers its ref.
func screening(t *testing.T, w *testkit.World, name, checks, safeguarding, status string) string {
	t.Helper()
	ref := fmt.Sprintf("APP-9%03d-%05d", rand.IntN(1_000), rand.IntN(100_000))
	sample(t, w, `INSERT INTO command_teacher_screenings (ref, name, country, flag, subjects, level, checks, score, safeguarding, status, submitted_at, position)
		VALUES ($1, $2, 'Uganda', 'UG', 'Mathematics', 'Primary, Lower Sec', $3::jsonb, 88, $4, $5, '2026-10-18T07:24:00Z', 9999)`,
		`DELETE FROM command_teacher_screenings WHERE ref = $1`, ref, name, checks, safeguarding, status)
	return ref
}

const cleanChecks = `[{"label":"Identity Verified","state":"ok"},{"label":"Documents Clear","state":"ok"},{"label":"Qualifications Valid","state":"ok"}]`
const failedChecks = `[{"label":"Identity Mismatch","state":"fail"},{"label":"Documents Clear","state":"ok"},{"label":"Qualifications Valid","state":"ok"}]`

func queuePage(t *testing.T, w *testkit.World, admin int64) map[string]any {
	t.Helper()
	code, page := w.Call(admin, http.MethodGet, trustQueuePath, nil)
	if code != http.StatusOK {
		t.Fatalf("trust queue: %d %v", code, page)
	}
	return page
}

func applicationOn(page map[string]any, ref string) map[string]any {
	for _, a := range page["applications"].([]any) {
		if a.(map[string]any)["ref"] == ref {
			return a.(map[string]any)
		}
	}
	return nil
}

func TestTheQueueListsScreenedApplicationsThenMapleOnesAndCountsTheTabs(t *testing.T) {
	w := commandWorld(t)
	admin := w.Person("admin", "", 0)
	before := queuePage(t, w, admin)["figures"].(map[string]any)

	ready := screening(t, w, "Sarah Namubiru", cleanChecks, "clear", "ready")
	screening(t, w, "Grace Achieng", failedChecks, "alert", "flagged")
	screening(t, w, "Mary Wanjiku", cleanChecks, "clear", "info")
	screening(t, w, "Peter Atim", cleanChecks, "clear", "approved")
	var id int64
	if err := w.Pool.QueryRow(t.Context(), `SELECT id FROM command_teacher_screenings WHERE ref = $1`, ready).Scan(&id); err != nil {
		t.Fatal(err)
	}
	if _, err := w.Pool.Exec(t.Context(), `INSERT INTO command_screening_documents (screening_id, position, title, file_name) VALUES ($1, 1, 'National ID / Passport', 'sarah_id.pdf')`, id); err != nil {
		t.Fatal(err)
	}
	if _, err := w.Pool.Exec(t.Context(), `UPDATE command_teacher_screenings SET ai_read = '{"confidence":"High Confidence","rows":[],"fit":[]}' WHERE id = $1`, id); err != nil {
		t.Fatal(err)
	}
	teacher := w.Person("teacher", "", 0)
	sample(t, w, `INSERT INTO teacher_applications (user_id, status, answers, submitted_at) VALUES ($1, 'submitted', '{"country":"ke","subjects":["mathematics"],"levels":["primary"]}', now())`,
		`DELETE FROM teacher_applications WHERE user_id = $1`, teacher)
	sample(t, w, `INSERT INTO teacher_application_documents (user_id, kind, file_name, content_type, size_bytes, sha256, storage_key)
		VALUES ($1, 'government_id', 'passport.pdf', 'application/pdf', 10, repeat('a', 64), 'test/teacher-id')`,
		`DELETE FROM teacher_application_documents WHERE user_id = $1`, teacher)
	var kept int64
	_ = w.Pool.QueryRow(t.Context(), `SELECT amount FROM maple_brought_forward WHERE page = 'trust-queue' AND measure = 'change:total' AND period = 'all'`).Scan(&kept)
	if _, err := w.Pool.Exec(t.Context(), `INSERT INTO maple_brought_forward (page, measure, period, amount) VALUES ('trust-queue', 'change:total', 'all', 18)
		ON CONFLICT (page, measure, period) DO UPDATE SET amount = 18`); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		_, _ = w.Pool.Exec(context.Background(), `UPDATE maple_brought_forward SET amount = $1 WHERE page = 'trust-queue' AND measure = 'change:total' AND period = 'all'`, kept)
	})

	page := queuePage(t, w, admin)
	a := applicationOn(page, ready)
	if a == nil || a["name"] != "Sarah Namubiru" || a["status"] != "ready" || a["flag"] != "UG" || a["score"].(float64) != 88 {
		t.Fatalf("screened application: %v", a)
	}
	if docs := a["documents"].([]any); len(docs) != 1 || docs[0].(map[string]any)["file"] != "sarah_id.pdf" || docs[0].(map[string]any)["stored"] != false {
		t.Fatalf("documents: %v", a["documents"])
	}
	if a["read"].(map[string]any)["confidence"] != "High Confidence" || a["maple"] != nil {
		t.Fatalf("read and maple: %v %v", a["read"], a["maple"])
	}
	m := applicationOn(page, fmt.Sprintf("TA-%06d", teacher))
	if m == nil || m["status"] != "review" || m["country"] != "KE" || m["maple"].(map[string]any)["user_id"].(float64) != float64(teacher) {
		t.Fatalf("Maple application: %v", m)
	}
	checks := m["checks"].([]any)
	if checks[0].(map[string]any)["state"] != "warn" || checks[0].(map[string]any)["label"] != "Government ID not checked yet" || checks[1].(map[string]any)["state"] != "fail" || checks[2].(map[string]any)["state"] != "warn" {
		t.Fatalf("a Maple application's checks are its documents: %v", checks)
	}
	if m["photo"] != fmt.Sprintf("/photo-%d", teacher) || a["photo"] != nil {
		t.Fatalf("a Maple applicant's own photo, and none for a screened one without: %v %v", m["photo"], a["photo"])
	}
	if doc := m["documents"].([]any)[0].(map[string]any); doc["stored"] != true || doc["opened"] != false {
		t.Fatalf("a Maple application's documents are stored, and not yet opened: %v", m["documents"])
	}
	if _, err := w.Pool.Exec(t.Context(), `UPDATE teacher_application_documents SET opened_at = now(), opened_by = $2 WHERE user_id = $1`, teacher, admin); err != nil {
		t.Fatal(err)
	}
	seen := applicationOn(queuePage(t, w, admin), fmt.Sprintf("TA-%06d", teacher))
	if check := seen["checks"].([]any)[0].(map[string]any); check["state"] != "ok" || check["label"] != "Government ID" || seen["documents"].([]any)[0].(map[string]any)["opened"] != true {
		t.Fatalf("once an administrator has opened it: %v %v", seen["checks"], seen["documents"])
	}
	f := page["figures"].(map[string]any)
	for key, more := range map[string]float64{"total": 4, "ready": 1, "review": 2, "flagged": 1} {
		if f[key].(float64) != before[key].(float64)+more {
			t.Fatalf("%s: %v then %v", key, before[key], f[key])
		}
	}
	if page["changes"].(map[string]any)["total"].(float64) != 18 {
		t.Fatalf("change brought forward: %v", page["changes"])
	}
}

func TestDecisionsFollowTheQueueRulesAndAreRecorded(t *testing.T) {
	w := commandWorld(t)
	admin := w.Person("admin", "", 0)
	decide := func(ref, action, note string) (int, map[string]any) {
		return w.Call(admin, http.MethodPost, trustQueuePath+ref+"/decide/", map[string]any{"action": action, "note": note})
	}

	flagged := screening(t, w, "Grace Achieng", failedChecks, "alert", "flagged")
	if code, body := decide(flagged, "reject", ""); code != http.StatusBadRequest || body["code"] != "reason_needed" {
		t.Fatalf("reject without a reason: %d %v", code, body)
	}
	if code, body := decide(flagged, "approve", ""); code != http.StatusConflict || body["code"] != "blockers" {
		t.Fatalf("approve over blockers without an override: %d %v", code, body)
	}
	if code, body := decide(flagged, "approve", "Checked the ID in person at the Kampala office"); code != http.StatusOK || body["status"] != "approved" || body["override"] != true {
		t.Fatalf("override: %d %v", code, body)
	}
	if code, body := decide(flagged, "reject", "Too late"); code != http.StatusConflict || body["code"] != "decided" {
		t.Fatalf("a decided application stays decided: %d %v", code, body)
	}

	review := screening(t, w, "Mary Wanjiku", cleanChecks, "clear", "review")
	if code, body := decide(review, "requestInfo", "Please upload a clearer teaching licence"); code != http.StatusOK || body["status"] != "info" {
		t.Fatalf("request information: %d %v", code, body)
	}
	if code, body := decide(review, "escalate", ""); code != http.StatusOK || body["status"] != "escalated" {
		t.Fatalf("escalate: %d %v", code, body)
	}
	if code, body := decide("TA-000001", "requestInfo", "More please"); code != http.StatusConflict || body["code"] != "maple_application" {
		t.Fatalf("a Maple application: %d %v", code, body)
	}
	if code, _ := decide("APP-0000-00000", "approve", ""); code != http.StatusNotFound {
		t.Fatalf("no such application: %d", code)
	}

	history := applicationOn(queuePage(t, w, admin), review)["history"].([]any)
	if len(history) != 2 || history[0].(map[string]any)["action"] != "escalate" || history[1].(map[string]any)["note"] != "Please upload a clearer teaching licence" {
		t.Fatalf("history, newest first: %v", history)
	}
	if history[0].(map[string]any)["by"] == "" {
		t.Fatalf("history names the admin: %v", history)
	}
}

func TestBulkApprovalSkipsBlockersAndAssignmentAndNotesAreRecorded(t *testing.T) {
	w := commandWorld(t)
	admin := w.Person("admin", "", 0)
	clean := screening(t, w, "Sarah Namubiru", cleanChecks, "clear", "ready")
	blocked := screening(t, w, "Ahmed Ibrahim", failedChecks, "clear", "flagged")
	code, body := w.Call(admin, http.MethodPost, trustQueuePath+"approve/", map[string]any{"refs": []string{clean, blocked, "TA-000001"}})
	if code != http.StatusOK || len(body["approved"].([]any)) != 1 || body["approved"].([]any)[0] != clean || len(body["skipped"].([]any)) != 2 {
		t.Fatalf("bulk approval: %d %v", code, body)
	}
	if code, _ := w.Call(admin, http.MethodPost, trustQueuePath+"approve/", map[string]any{"refs": []string{}}); code != http.StatusBadRequest {
		t.Fatalf("nothing ticked: %d", code)
	}

	if code, body := w.Call(admin, http.MethodPost, trustQueuePath+blocked+"/assign/", nil); code != http.StatusOK || body["assigned_to"] == "" {
		t.Fatalf("assign: %d %v", code, body)
	}
	if code, body := w.Call(admin, http.MethodPost, trustQueuePath+blocked+"/notes/", map[string]any{"note": "Asked the issuer to confirm the certificate."}); code != http.StatusCreated {
		t.Fatalf("note: %d %v", code, body)
	}
	if code, _ := w.Call(admin, http.MethodPost, trustQueuePath+blocked+"/notes/", map[string]any{"note": "  "}); code != http.StatusBadRequest {
		t.Fatalf("an empty note: %d", code)
	}
	a := applicationOn(queuePage(t, w, admin), blocked)
	if a["assigned_to"] == "" || len(a["history"].([]any)) != 2 || a["history"].([]any)[0].(map[string]any)["action"] != "note" {
		t.Fatalf("assigned and noted: %v %v", a["assigned_to"], a["history"])
	}

	teacher := w.Person("teacher", "", 0)
	if code, _ := w.Call(teacher, http.MethodGet, trustQueuePath, nil); code != http.StatusForbidden {
		t.Fatalf("only Maple's admins: %d", code)
	}
}
