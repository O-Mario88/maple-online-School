package command_test

import (
	"context"
	"fmt"
	"net/http"
	"sync/atomic"
	"testing"
	"time"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

const trustHubPath = "/api/v1/command/trust/"

// hubMade numbers the test's applications and cases so their refs differ.
var hubMade atomic.Int64

const cleanResults = `[{"label":"Identity Verification","text":"Match found","state":"ok","view":false},
	{"label":"Academic Credentials","text":"Verified with issuer","state":"ok","view":true},
	{"label":"Teaching Experience","text":"Looks valid","state":"ok","view":true},
	{"label":"Criminal Record Check","text":"No record found","state":"ok","view":true}]`
const failedResults = `[{"label":"Identity Verification","text":"Match found","state":"ok","view":false},
	{"label":"Academic Credentials","text":"Potential mismatch","state":"fail","view":true},
	{"label":"Teaching Experience","text":"Looks valid","state":"ok","view":true}]`

// hubRef is a six-figure number no earlier run used.
func hubRef() int64 {
	return 100000 + (time.Now().UnixMicro()/10+hubMade.Add(1))%900000
}

// hubApplication adds an application the AI reviewed and answers its ref.
func hubApplication(t *testing.T, w *testkit.World, name, results, risk, status string) string {
	t.Helper()
	n := hubRef()
	ref := fmt.Sprintf("TCH-%d", n)
	sample(t, w, `INSERT INTO command_hub_applications (ref, app_id, name, email, flag, city, qualification, subjects, risk, status, applied_at, ai_minutes, results, ai_summary, position)
		VALUES ($1, 'TCH-2026-'||$2::text, $3, 'someone@example.com', 'UG', 'Kampala, Uganda', 'B.Ed (Hons)', 'Mathematics', $4, $5, '2026-10-26T11:32:00Z', 3, $6::jsonb, 'All checks passed.', 9999)`,
		`DELETE FROM command_hub_applications WHERE ref = $1`, ref, fmt.Sprint(n), name, risk, status, results)
	return ref
}

// trustCase adds a case on a tab and answers its ref.
func trustCase(t *testing.T, w *testkit.World, tab, risk, status string) string {
	t.Helper()
	ref := fmt.Sprintf("ZZ-%d", hubRef())
	sample(t, w, `INSERT INTO command_trust_cases (ref, tab, title, owner, flag, signal, risk, reported_at, status, ai, position)
		VALUES ($1, $2, 'S3 Chemistry: Organic Basics', 'Brian Ssali', 'UG', 'Quality score 61', $3, '2026-10-26T06:40:00Z', $4, 'Four videos fail to load.', 9999)`,
		`DELETE FROM command_trust_cases WHERE ref = $1`, ref, tab, risk, status)
	return ref
}

// keepForward sets a figure the hub brought forward for the test and puts the old one back after it.
func keepForward(t *testing.T, w *testkit.World, measure string, amount int64) {
	t.Helper()
	keepForwardOn(t, w, "trust", measure, amount)
}

// keepForwardOn sets a figure a page brought forward for the test and puts the old one back after it.
func keepForwardOn(t *testing.T, w *testkit.World, page, measure string, amount int64) {
	t.Helper()
	var kept int64
	had := w.Pool.QueryRow(t.Context(), `SELECT amount FROM maple_brought_forward WHERE page = $1 AND measure = $2 AND period = 'all'`, page, measure).Scan(&kept) == nil
	if _, err := w.Pool.Exec(t.Context(), `INSERT INTO maple_brought_forward (page, measure, period, amount) VALUES ($1, $2, 'all', $3)
		ON CONFLICT (page, measure, period) DO UPDATE SET amount = EXCLUDED.amount`, page, measure, amount); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		if had {
			_, _ = w.Pool.Exec(context.Background(), `UPDATE maple_brought_forward SET amount = $3 WHERE page = $1 AND measure = $2 AND period = 'all'`, page, measure, kept)
			return
		}
		_, _ = w.Pool.Exec(context.Background(), `DELETE FROM maple_brought_forward WHERE page = $1 AND measure = $2 AND period = 'all'`, page, measure)
	})
}

func hubPage(t *testing.T, w *testkit.World, admin int64) map[string]any {
	t.Helper()
	code, page := w.Call(admin, http.MethodGet, trustHubPath, nil)
	if code != http.StatusOK {
		t.Fatalf("trust hub: %d %v", code, page)
	}
	return page
}

func caseOn(page map[string]any, ref string) map[string]any {
	for _, c := range page["cases"].([]any) {
		if c.(map[string]any)["ref"] == ref {
			return c.(map[string]any)
		}
	}
	return nil
}

func count(page map[string]any, group, key string) float64 {
	return page[group].(map[string]any)[key].(float64)
}

func TestTrustAndSafetyListsApplicationsCasesAndNetworkPostsAndCountsThem(t *testing.T) {
	w := commandWorld(t)
	admin := w.Person("admin", "", 0)
	keepForward(t, w, "tab:subject-quality", 14)
	keepForward(t, w, "auto_approved", 86)
	keepForward(t, w, "change:auto_approved", 18)
	before := hubPage(t, w, admin)

	ready := hubApplication(t, w, "Agnes Nakato", cleanResults, "Low", "ready")
	hubApplication(t, w, "Fatima Issa", failedResults, "High", "blocked")
	open := trustCase(t, w, "Subject Quality", "Medium", "Needs Review")
	trustCase(t, w, "Appeals", "Low", "Upheld")
	author := w.Person("teacher", "", 0)
	var post, reported int64
	if err := w.Pool.QueryRow(t.Context(), `INSERT INTO net_posts (author_id, kind, scope, body, status) VALUES ($1, 'post', 'teachers', 'Free fractions worksheets for P5', 'pending') RETURNING id`, author).Scan(&post); err != nil {
		t.Fatal(err)
	}
	if err := w.Pool.QueryRow(t.Context(), `INSERT INTO net_posts (author_id, kind, scope, body) VALUES ($1, 'question', 'teachers', 'Who else marks on Sundays?') RETURNING id`, author).Scan(&reported); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		_, _ = w.Pool.Exec(context.Background(), `DELETE FROM net_reports WHERE post_id = ANY($1)`, []int64{post, reported})
		_, _ = w.Pool.Exec(context.Background(), `DELETE FROM net_posts WHERE id = ANY($1)`, []int64{post, reported})
	})
	if _, err := w.Pool.Exec(t.Context(), `INSERT INTO net_reports (post_id, reporter_id, reason) VALUES ($1, $2, 'spam links')`, reported, admin); err != nil {
		t.Fatal(err)
	}
	teacher := w.Person("teacher", "", 0)
	sample(t, w, `INSERT INTO teacher_applications (user_id, status, answers, submitted_at)
		VALUES ($1, 'submitted', '{"country":"ke","city":"Nairobi","subjects":["Physics"],"levels":["a_level"],"education":[{"title":"B.Sc Physics"}]}', now())`,
		`DELETE FROM teacher_applications WHERE user_id = $1`, teacher)
	sample(t, w, `INSERT INTO teacher_application_documents (user_id, kind, file_name, content_type, size_bytes, sha256, storage_key)
		VALUES ($1, 'government_id', 'passport.pdf', 'application/pdf', 10, repeat('a', 64), 'test/hub-teacher-id')`,
		`DELETE FROM teacher_application_documents WHERE user_id = $1`, teacher)

	page := hubPage(t, w, admin)
	if got := count(page, "figures", "applications") - count(before, "figures", "applications"); got != 2 {
		t.Errorf("open applications rose by %v, want 2 (Agnes and the application made on Maple)", got)
	}
	if got := count(page, "figures", "high_risk") - count(before, "figures", "high_risk"); got != 2 {
		t.Errorf("high risk rose by %v, want 2 (the blocked one, and the Maple one missing its certificate)", got)
	}
	if got := count(page, "tabs", "Subject Quality") - count(before, "tabs", "Subject Quality"); got != 1 {
		t.Errorf("Subject Quality rose by %v, want 1 (the upheld appeal is closed)", got)
	}
	if got := count(page, "tabs", "Reported Content") - count(before, "tabs", "Reported Content"); got != 2 {
		t.Errorf("Reported Content rose by %v, want the 2 network posts", got)
	}
	if count(page, "figures", "auto_approved") < 86 || count(page, "changes", "auto_approved") != 18 {
		t.Errorf("auto-approvals aren't brought forward: %v %v", page["figures"], page["changes"])
	}
	if count(page, "tabs", "Subject Quality") < 15 {
		t.Errorf("Subject Quality doesn't add what was brought forward: %v", page["tabs"])
	}
	a := applicationOn(page, ready)
	if a == nil || a["email"] != "someone@example.com" || len(a["checks"].([]any)) != 3 || len(a["results"].([]any)) != 4 || a["ai_minutes"].(float64) != 3 {
		t.Errorf("Agnes as listed: %v", a)
	}
	maple := applicationOn(page, fmt.Sprintf("TA-%06d", teacher))
	if maple == nil || maple["risk"] != "High" || maple["city"] != "Nairobi" || maple["qualification"] != "B.Sc Physics" || maple["ai_minutes"] != nil || maple["flag"] != "KE" {
		t.Errorf("the application made on Maple: %v", maple)
	}
	if c := caseOn(page, open); c == nil || c["post_id"] != nil || c["status"] != "Needs Review" {
		t.Errorf("the open case: %v", c)
	}
	waiting, flagged := caseOn(page, fmt.Sprintf("NP-%d", post)), caseOn(page, fmt.Sprintf("NP-%d", reported))
	if waiting == nil || waiting["risk"] != "Low" || waiting["signal"] != "Waiting for approval" || waiting["post_id"].(float64) != float64(post) {
		t.Errorf("the post waiting for approval: %v", waiting)
	}
	if flagged == nil || flagged["risk"] != "Medium" || flagged["signal"] != "Reported 1×: spam links" || flagged["title"] != "Question: “Who else marks on Sundays?”" {
		t.Errorf("the reported post: %v", flagged)
	}
	if code, _ := w.Call(w.Person("teacher", "", 0), http.MethodGet, trustHubPath, nil); code != http.StatusForbidden {
		t.Errorf("a teacher read Trust & Safety: %d", code)
	}
}

func decide(t *testing.T, w *testkit.World, admin int64, path, action, note string) (int, map[string]any) {
	t.Helper()
	return w.Call(admin, http.MethodPost, path, map[string]any{"action": action, "note": note})
}

func TestAnApplicationIsDecidedUnderTheQueueRulesAndKeepsItsTrail(t *testing.T) {
	w := commandWorld(t)
	admin := w.Person("admin", "", 0)
	clean := hubApplication(t, w, "Agnes Nakato", cleanResults, "Low", "ready")
	failed := hubApplication(t, w, "James Kato", failedResults, "High", "escalated")
	at := func(ref string) string { return trustHubPath + "applications/" + ref + "/" }

	if code, out := decide(t, w, admin, at(clean)+"decide/", "approve", ""); code != http.StatusOK || out["status"] != "approved" {
		t.Fatalf("approve: %d %v", code, out)
	}
	if code, out := decide(t, w, admin, at(clean)+"decide/", "block", "Late"); code != http.StatusConflict || out["code"] != "decided" {
		t.Errorf("a decided application was decided again: %d %v", code, out)
	}
	if code, out := decide(t, w, admin, at(failed)+"decide/", "approve", ""); code != http.StatusConflict || out["code"] != "blockers" {
		t.Errorf("approved over a failed result without a reason: %d %v", code, out)
	}
	if code, out := decide(t, w, admin, at(failed)+"decide/", "block", ""); code != http.StatusBadRequest || out["code"] != "reason_needed" {
		t.Errorf("blocked without a reason: %d %v", code, out)
	}
	if code, out := decide(t, w, admin, at(failed)+"decide/", "requestInfo", "Send the original certificate"); code != http.StatusOK || out["status"] != "info" {
		t.Fatalf("request information: %d %v", code, out)
	}
	if code, out := decide(t, w, admin, at(failed)+"decide/", "approve", "The issuer confirmed it by phone"); code != http.StatusOK || out["override"] != true {
		t.Errorf("override: %d %v", code, out)
	}
	if code, _ := w.Call(admin, http.MethodPost, at(failed)+"assign/", nil); code != http.StatusOK {
		t.Errorf("assign: %d", code)
	}
	if code, _ := w.Call(admin, http.MethodPost, at(failed)+"notes/", map[string]any{"note": "Checked the referees"}); code != http.StatusCreated {
		t.Errorf("note: %d", code)
	}
	a := applicationOn(hubPage(t, w, admin), failed)
	history := a["history"].([]any)
	if len(history) != 4 || history[0].(map[string]any)["action"] != "note" || history[2].(map[string]any)["override"] != true || a["assigned_to"] == "" {
		t.Errorf("James's trail: %v, assigned to %v", history, a["assigned_to"])
	}
	if code, out := decide(t, w, admin, at("TA-000042")+"decide/", "escalate", ""); code != http.StatusConflict || out["code"] != "maple_application" {
		t.Errorf("escalated an application made on Maple: %d %v", code, out)
	}
	if code, _ := decide(t, w, w.Person("teacher", "", 0), at(clean)+"decide/", "approve", ""); code != http.StatusForbidden {
		t.Errorf("a teacher decided an application: %d", code)
	}
}

func TestACaseTakesItsTabsDecisionsAndStaysClosed(t *testing.T) {
	w := commandWorld(t)
	admin := w.Person("admin", "", 0)
	quality := trustCase(t, w, "Subject Quality", "Medium", "Needs Review")
	copyright := trustCase(t, w, "Copyright & IP", "High", "Under Investigation")
	at := func(ref string) string { return trustHubPath + "cases/" + ref + "/decide/" }

	if code, out := decide(t, w, admin, at(quality), "uphold", "x"); code != http.StatusBadRequest {
		t.Errorf("an appeal's decision on a quality case: %d %v", code, out)
	}
	if code, out := decide(t, w, admin, at(quality), "remove", ""); code != http.StatusBadRequest || out["code"] != "reason_needed" {
		t.Errorf("removed without a reason: %d %v", code, out)
	}
	if code, out := decide(t, w, admin, at(quality), "fix", "Replace the four broken videos"); code != http.StatusOK || out["status"] != "Needs Review" {
		t.Fatalf("ask the teacher to fix: %d %v", code, out)
	}
	if code, out := decide(t, w, admin, at(quality), "resolve", ""); code != http.StatusOK || out["status"] != "Resolved" {
		t.Fatalf("resolve: %d %v", code, out)
	}
	if code, out := decide(t, w, admin, at(quality), "fix", "Again"); code != http.StatusConflict || out["code"] != "closed" {
		t.Errorf("a closed case was decided again: %d %v", code, out)
	}
	if code, out := decide(t, w, admin, at(copyright), "dismiss", ""); code != http.StatusBadRequest || out["code"] != "reason_needed" {
		t.Errorf("a high-risk case was dismissed without a reason: %d %v", code, out)
	}
	if code, out := decide(t, w, admin, at(copyright), "dismiss", "Fair use: quoted with citation"); code != http.StatusOK || out["status"] != "Resolved" {
		t.Errorf("dismiss with a reason: %d %v", code, out)
	}
	page := hubPage(t, w, admin)
	q := caseOn(page, quality)
	if q["note"] != "Replace the four broken videos" || len(q["history"].([]any)) != 2 {
		t.Errorf("the quality case lost its reason or trail: %v", q)
	}
	if code, out := decide(t, w, admin, at("NP-1"), "fix", "Stop it"); code != http.StatusConflict || out["code"] != "network_post" {
		t.Errorf("warned a network post's author: %d %v", code, out)
	}
}
