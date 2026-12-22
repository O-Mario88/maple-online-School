package usergrowth_test

import (
	"bytes"
	"context"
	"encoding/csv"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
	"github.com/O-Mario88/maple-online-School/api/internal/usergrowth"
)

const usersPath = "/api/v1/command/users/"

// post records who was sent which link.
type post struct{ resets, activations, founders []int64 }

func (p *post) SendReset(_ context.Context, user int64) error {
	p.resets = append(p.resets, user)
	return nil
}

func (p *post) SendActivation(_ context.Context, user int64) error {
	p.activations = append(p.activations, user)
	return nil
}

func (p *post) SendFounderVerified(_ context.Context, user int64) error {
	p.founders = append(p.founders, user)
	return nil
}

func world(t *testing.T) (*testkit.World, *post) { return worldWith(t, "") }

// worldWith is a world whose analytics service is at the address, "" for none.
func worldWith(t *testing.T, analytics string) (*testkit.World, *post) {
	t.Helper()
	w := testkit.New(t)
	sent := &post{}
	r := chi.NewRouter()
	w.Auth.WithSessions(w.Ids).Mount(r)
	usergrowth.NewHandler(w.Pool, sent, usergrowth.NewAnalytics(analytics), w.Auth.RequireUser).Mount(r)
	w.Router = r
	return w, sent
}

func exec(t *testing.T, w *testkit.World, query string, args ...any) {
	t.Helper()
	if _, err := w.Pool.Exec(context.Background(), query, args...); err != nil {
		t.Fatalf("fixture: %v", err)
	}
}

func one[T any](t *testing.T, w *testkit.World, query string, args ...any) T {
	t.Helper()
	var v T
	if err := w.Pool.QueryRow(context.Background(), query, args...).Scan(&v); err != nil {
		t.Fatalf("read back: %v", err)
	}
	return v
}

func path(user int64, rest string) string { return fmt.Sprintf("%s%d/%s", usersPath, user, rest) }

func do(t *testing.T, w *testkit.World, admin, user int64, action, reason string, want int) map[string]any {
	t.Helper()
	code, res := w.Call(admin, http.MethodPost, path(user, action+"/"), map[string]any{"reason": reason})
	if code != want {
		t.Fatalf("%s: %d %v, want %d", action, code, res, want)
	}
	return res
}

func can(p map[string]any, action string) bool {
	list, _ := p["actions"].([]any)
	return slices.Contains(list, any(action))
}

func TestOnlyMaplesAdminsSeeTheDirectory(t *testing.T) {
	w, _ := world(t)
	school := w.School("Directory School")
	for _, user := range []int64{0, w.Person("teacher", "headteacher", school), w.Person("student", "", 0), w.Person("institution", "registrar", school)} {
		for _, p := range []string{usersPath, usersPath + "summary/", path(max(user, 1), "")} {
			if code, _ := w.Call(user, http.MethodGet, p, nil); code != http.StatusForbidden && code != http.StatusUnauthorized {
				t.Errorf("user %d reads %s: %d", user, p, code)
			}
		}
		if code, _ := w.Call(user, http.MethodPost, usersPath+"export/", map[string]any{"reason": "for a report"}); code == http.StatusOK {
			t.Errorf("user %d exports the directory", user)
		}
	}
}

func TestTheDirectoryIsSearchedFilteredAndMasked(t *testing.T) {
	w, _ := world(t)
	admin := w.Person("admin", "", 0)
	school := w.School("Masindi Hill School")
	name := one[string](t, w, `SELECT name FROM institutions_institution WHERE id = $1`, school)
	teacher := w.Person("teacher", "class_teacher", school)
	alone := w.Person("student", "", 0)
	tag := fmt.Sprintf("Nakato%d", teacher)
	exec(t, w, `UPDATE accounts_user SET email = 'nakato.b' || id || '@masindi.test', full_name = $2 || ' Busingye', phone = '+25677' || lpad(id::text, 7, '0') WHERE id = $1`, teacher, tag)
	exec(t, w, `UPDATE accounts_user SET full_name = $2 || ' Alone', email_verified = false, date_joined = now() - interval '200 days' WHERE id = $1`, alone, tag)
	exec(t, w, `INSERT INTO access_plans (id, payer, name, monthly_minor, summary, position) VALUES ('directory-test', 'school', 'Directory Plan', 1000, '', 999)
		ON CONFLICT (id) DO NOTHING`)
	exec(t, w, `INSERT INTO access_subscriptions (payer, school_id, trial_start, plan_id, paid_until) VALUES ('school', $1, current_date - 90, 'directory-test', current_date + 90)`, school)
	t.Cleanup(func() {
		_, _ = w.Pool.Exec(context.Background(), `DELETE FROM access_subscriptions WHERE school_id = $1`, school)
	})

	rows := func(query string) []map[string]any {
		t.Helper()
		code, res := w.Call(admin, http.MethodGet, usersPath+"?"+query, nil)
		if code != http.StatusOK {
			t.Fatalf("%s: %d %v", query, code, res)
		}
		out := []map[string]any{}
		for _, x := range res["results"].([]any) {
			out = append(out, x.(map[string]any))
		}
		return out
	}
	found := rows("q=" + strings.ReplaceAll(name, " ", "%20"))
	if len(found) != 1 || testkit.ID(found[0]) != teacher {
		t.Fatalf("a school's name finds its people: %v", found)
	}
	got := found[0]
	if email := got["email"].(string); !strings.HasPrefix(email, "nakato.b***@") || strings.Contains(email, fmt.Sprint(teacher)) {
		t.Errorf("the address is masked: %v", email)
	}
	if got["school"] != name || got["status"] != "active" || got["plan"] != "school" || got["plan_name"] != "Directory Plan" {
		t.Errorf("a teacher at a paying school: %v", got)
	}
	// D-20: the school's name also finds the parents of its learners, as the directory's school says, and nobody else.
	learner, parent := w.Person("student", "student", school), w.Person("parent", "", 0)
	w.LinkParent(parent, learner, "approved")
	ids := []any{}
	for _, r := range rows("q=" + strings.ReplaceAll(name, " ", "%20") + "&size=8") {
		ids = append(ids, testkit.ID(r))
	}
	if len(ids) != 3 || !slices.Contains(ids, any(parent)) || !slices.Contains(ids, any(learner)) {
		t.Errorf("a school's name finds its teacher, learner and the learner's parent: %v", ids)
	}
	if r := rows(fmt.Sprintf("q=U-%d&status=pending", alone)); len(r) != 1 || r[0]["plan"] != "free" || r[0]["school"] != "" {
		t.Errorf("a learner on their own, still to confirm, past the free month: %v", r)
	}
	for query, want := range map[string]int{
		"": 2, "&context=school": 1, "&context=independent": 1, "&role=student": 1, "&status=pending": 1, "&plan=school": 1,
		"&joined=30d": 1, "&country=KE": 0,
	} {
		if r := rows("q=" + strings.ToLower(tag) + query); len(r) != want {
			t.Errorf("%s: %d rows, want %d", query, len(r), want)
		}
	}
	if r := rows(fmt.Sprintf("q=77%07d", teacher)); len(r) != 1 {
		t.Errorf("a phone number finds one person: %v", r)
	}
	if r := rows("q=%25"); len(r) != 0 {
		t.Errorf("a percent sign is only a character: %d rows", len(r))
	}
	if r := rows("q=" + tag + "&sort=name&dir=desc"); r[0]["name"] != tag+" Busingye" {
		t.Errorf("sorted by name, last first: %v", r)
	}
	if code, res := w.Call(admin, http.MethodGet, usersPath+"?size=5", nil); code != http.StatusOK || len(res["results"].([]any)) > 5 ||
		res["pages"].(float64) != float64((int64(res["total"].(float64))+4)/5) {
		t.Errorf("five to a page for phones: %d %v of %v", code, res["pages"], res["total"])
	}
	for _, bad := range []string{"role=boss", "sort=password", "joined=1d", "status=x", "size=1000"} {
		if code, _ := w.Call(admin, http.MethodGet, usersPath+"?"+bad, nil); code != http.StatusBadRequest {
			t.Errorf("%s is refused: %d", bad, code)
		}
	}
}

func TestSuspendingAnAccountSignsItOutAtOnce(t *testing.T) {
	w, _ := world(t)
	admin, teacher := w.Person("admin", "", 0), w.Person("teacher", "", 0)
	w.Tokens.Now = func() time.Time { return time.Now().Add(-5 * time.Second) }
	pair, err := w.Tokens.IssuePair(teacher)
	if err != nil {
		t.Fatal(err)
	}
	w.Tokens.Now = nil
	renew := func(token string) (int, map[string]any) {
		return w.CallWithHeaders(0, http.MethodPost, "/api/v1/auth/token/refresh/", map[string]any{"refresh": token}, map[string]string{"User-Agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 19_0)"})
	}
	code, fresh := renew(pair.Refresh)
	if code != http.StatusOK {
		t.Fatalf("a working token renews: %d %v", code, fresh)
	}
	_, before := w.Call(admin, http.MethodGet, path(teacher, ""), nil)
	if d := before["devices"].([]any); len(d) != 1 || d[0] != "iPhone" {
		t.Fatalf("the device they renewed on: %v", d)
	}
	if code, _ := w.Call(admin, http.MethodPost, path(teacher, "suspend/"), map[string]any{"reason": " x "}); code != http.StatusBadRequest {
		t.Errorf("a reason is needed: %d", code)
	}
	after := do(t, w, admin, teacher, "suspend", "Shared their password with a class", http.StatusOK)
	if after["status"] != "suspended" || len(after["devices"].([]any)) != 0 || after["suspend_reason"] != "Shared their password with a class" || !can(after, "reactivate") || can(after, "suspend") {
		t.Errorf("suspended: %v", after)
	}
	if code, _ := renew(fresh["refresh"].(string)); code != http.StatusUnauthorized {
		t.Errorf("their token still renews: %d", code)
	}
	if code, _ := w.Call(teacher, http.MethodGet, "/api/v1/auth/me/", nil); code != http.StatusUnauthorized {
		t.Errorf("they still get in: %d", code)
	}
	if n := one[int](t, w, `SELECT count(*) FROM identity_revoked_tokens WHERE user_id = $1`, teacher); n != 2 {
		t.Errorf("the used token and the open one are on the revoked list: %d", n)
	}
	if n := one[int](t, w, `SELECT count(*) FROM command_security_events WHERE resource = $1`, fmt.Sprintf("User %d: Shared their password with a class", teacher)); n != 1 {
		t.Errorf("the platform's log keeps it: %d", n)
	}
	back := do(t, w, admin, teacher, "reactivate", "They asked and it is settled", http.StatusOK)
	if back["status"] != "active" || len(back["events"].([]any)) != 2 {
		t.Errorf("reactivated, both steps in the trail: %v", back)
	}
	do(t, w, admin, teacher, "reactivate", "Once more for luck", http.StatusConflict)
}

func TestSigningOutEverywhereStopsOldTokensOnly(t *testing.T) {
	w, _ := world(t)
	admin, learner := w.Person("admin", "", 0), w.Person("student", "", 0)
	w.Tokens.Now = func() time.Time { return time.Now().Add(-5 * time.Second) }
	old, err := w.Tokens.IssuePair(learner)
	if err != nil {
		t.Fatal(err)
	}
	w.Tokens.Now = nil
	exec(t, w, `INSERT INTO identity_sessions (user_id, refresh_id, expires_at, device) VALUES ($1::bigint, 'sess-' || $1::bigint::text, now() + interval '1 day', 'Laptop')`, learner)
	do(t, w, admin, learner, "sign-out", "Lost their phone on the bus", http.StatusOK)
	me := func(token string) int {
		req := httptest.NewRequest(http.MethodGet, "/api/v1/auth/me/", nil)
		req.Header.Set("Authorization", "Bearer "+token)
		code, _ := w.Raw(0, req)
		return code
	}
	if code := me(old.Access); code != http.StatusUnauthorized {
		t.Errorf("an old token still works: %d", code)
	}
	w.Tokens.Now = func() time.Time { return time.Now().Add(2 * time.Second) }
	defer func() { w.Tokens.Now = nil }()
	again, err := w.Tokens.IssuePair(learner)
	if err != nil {
		t.Fatal(err)
	}
	if code := me(again.Access); code != http.StatusOK {
		t.Errorf("signing in again works: %d", code)
	}
}

func TestPasswordsAndAddressesAreSortedOutByEmail(t *testing.T) {
	w, sent := world(t)
	admin, learner := w.Person("admin", "", 0), w.Person("student", "", 0)
	exec(t, w, `UPDATE accounts_user SET email_verified = false, password = 'old' WHERE id = $1`, learner)
	school := w.School("Badge School")
	exec(t, w, `INSERT INTO learner_badges (learner_id, institution_id, code_hash, pin_hash) VALUES ($1, $2, sha256(convert_to('badge' || $1::bigint, 'UTF8')), 'x')`, learner, school)
	if res := do(t, w, admin, learner, "resend-verification", "They say it never came", http.StatusOK); res["qr_badge"] != true {
		t.Errorf("the QR badge they sign in with shows: %v", res)
	}
	res := do(t, w, admin, learner, "verify-email", "Confirmed over the phone", http.StatusOK)
	if res["email_verified"] != true || res["status"] != "active" || can(res, "verify-email") {
		t.Errorf("confirmed by hand: %v", res)
	}
	if res := do(t, w, admin, learner, "reset-password", "Someone else knew it", http.StatusOK); res["qr_badge"] != false {
		t.Errorf("the badge stops working with the password: %v", res)
	}
	if p := one[string](t, w, `SELECT password FROM accounts_user WHERE id = $1`, learner); p == "old" || !strings.HasPrefix(p, "!") {
		t.Errorf("the old password is gone: %q", p)
	}
	if !slices.Equal(sent.activations, []int64{learner}) || !slices.Equal(sent.resets, []int64{learner}) {
		t.Errorf("one email each: %+v", sent)
	}
}

func TestAnAdminRoleTakesTwoAdmins(t *testing.T) {
	w, _ := world(t)
	first, second, teacher := w.Person("admin", "", 0), w.Person("admin", "", 0), w.Person("teacher", "", 0)
	asked := do(t, w, first, teacher, "make-admin", "Joins the support team", http.StatusOK)
	if asked["role"] != "teacher" || can(asked, "approve-role") || asked["admin_request"].(map[string]any)["mine"] != true {
		t.Errorf("asking changes nothing yet: %v", asked)
	}
	do(t, w, first, teacher, "approve-role", "I approve my own", http.StatusConflict)
	if n := w.Notes(second, "admin_role"); n != 1 {
		t.Errorf("the other admins are told: %d", n)
	}
	if res := do(t, w, second, teacher, "approve-role", "Agreed with the team", http.StatusOK); res["role"] != "admin" || res["admin_request"] != nil {
		t.Errorf("approved by a second admin: %v", res)
	}
	if res := do(t, w, first, teacher, "remove-admin", "Left the support team", http.StatusOK); res["role"] != "admin" {
		t.Errorf("still an admin until someone approves: %v", res)
	}
	if res := do(t, w, second, teacher, "approve-role", "Confirmed they left", http.StatusOK); res["role"] != "teacher" {
		t.Errorf("back to what they were: %v", res)
	}
	student := w.Person("student", "", 0)
	do(t, w, first, student, "make-admin", "A learner can't be one", http.StatusConflict)
	do(t, w, first, first, "suspend", "Nobody acts on themselves", http.StatusConflict)
	do(t, w, first, second, "suspend", "Not while they're an admin", http.StatusConflict)
}

func TestAMapleAdminVerifiesASchoolFounderAndTheSchoolsTheyLead(t *testing.T) {
	w, sent := world(t)
	admin, teacher, learner := w.Person("admin", "", 0), w.Person("teacher", "", 0), w.Person("student", "", 0)
	founder := w.Person("institution", "", 0)
	exec(t, w, `UPDATE accounts_user SET verified_at = NULL, verified_by = NULL WHERE id = $1`, founder)
	for _, other := range []int64{teacher, learner} {
		_, res := w.Call(admin, http.MethodGet, path(other, ""), nil)
		if can(res, "verify-founder") {
			t.Errorf("only school accounts are verified as founders: %v", res["actions"])
		}
	}
	code, _ := w.Call(teacher, http.MethodPost, path(founder, "verify-founder/"), map[string]any{"reason": "Checked the school's licence"})
	if code != http.StatusForbidden {
		t.Errorf("a teacher can't verify a founder: %d", code)
	}

	res := do(t, w, admin, founder, "verify-founder", "Checked the school's licence", http.StatusOK)
	if can(res, "verify-founder") {
		t.Errorf("a verified founder with no unverified school has nothing left to verify: %v", res["actions"])
	}
	if one[bool](t, w, `SELECT verified_at IS NULL OR verified_by IS DISTINCT FROM $2 FROM accounts_user WHERE id = $1`, founder, admin) {
		t.Error("the founder is verified by the admin who checked them")
	}
	if n := one[int64](t, w, `SELECT count(*) FROM inbox_notifications WHERE user_id = $1 AND kind = 'account_verified'`, founder); n != 1 {
		t.Errorf("the founder is told once that they were verified: %d notices", n)
	}
	if !slices.Equal(sent.founders, []int64{founder}) {
		t.Errorf("the founder is emailed that they were verified (D-24): %v", sent.founders)
	}

	// The school they then create starts unverified, so it can't invite staff until Maple checks it too.
	school := w.School("Founder's New School")
	exec(t, w, `UPDATE institutions_institution SET verified_at = NULL, verified_by = NULL WHERE id = $1`, school)
	exec(t, w, `INSERT INTO institutions_institutionmembership (role, status, joined_at, institution_id, user_id) VALUES ('headteacher', 'active', now(), $1, $2)`, school, founder)
	_, res = w.Call(admin, http.MethodGet, path(founder, ""), nil)
	if !can(res, "verify-founder") {
		t.Fatalf("a founder who leads an unverified school is offered the check again: %v", res["actions"])
	}
	do(t, w, admin, founder, "verify-founder", "Checked the new school's licence", http.StatusOK)
	if one[bool](t, w, `SELECT verified_at IS NULL FROM institutions_institution WHERE id = $1`, school) {
		t.Error("the school the founder leads is verified with them")
	}
	if !slices.Equal(sent.founders, []int64{founder, founder}) {
		t.Errorf("the founder is emailed when their school is verified too: %v", sent.founders)
	}
	if n := one[int64](t, w, `SELECT count(*) FROM account_events WHERE user_id = $1 AND action = 'Verified as a school founder'`, founder); n != 2 {
		t.Errorf("each check is in the founder's trail: %d", n)
	}
}

func TestAFlagStaysUntilItIsReviewed(t *testing.T) {
	w, _ := world(t)
	admin, learner := w.Person("admin", "", 0), w.Person("student", "", 0)
	if res := do(t, w, admin, learner, "flag", "Several accounts on one phone", http.StatusOK); res["status"] != "flagged" || res["flag_reason"] != "Several accounts on one phone" {
		t.Errorf("flagged: %v", res)
	}
	if res := do(t, w, admin, learner, "review", "A family sharing a phone", http.StatusOK); res["status"] != "active" || can(res, "review") {
		t.Errorf("reviewed: %v", res)
	}
}

func TestTheExportIsLoggedAndSafeToOpen(t *testing.T) {
	w, _ := world(t)
	admin, learner := w.Person("admin", "", 0), w.Person("student", "", 0)
	tag := fmt.Sprintf("Exportee%d", learner)
	exec(t, w, `UPDATE accounts_user SET full_name = '=HYPERLINK("x") ' || $2 WHERE id = $1`, learner, tag)
	body, _ := json.Marshal(map[string]any{"reason": "Growth report " + tag})
	code, text := w.Raw(admin, httptest.NewRequest(http.MethodPost, usersPath+"export/?q="+tag, bytes.NewReader(body)))
	if code != http.StatusOK {
		t.Fatalf("export: %d %s", code, text)
	}
	rows, err := csv.NewReader(strings.NewReader(text)).ReadAll()
	if err != nil || len(rows) != 2 {
		t.Fatalf("a heading and one account: %v %v", rows, err)
	}
	if !strings.HasPrefix(rows[1][1], "'=") || !strings.Contains(rows[1][2], "***@") {
		t.Errorf("no formula runs and the address is masked: %v", rows[1])
	}
	if n := one[int](t, w, `SELECT count(*) FROM command_security_events WHERE action = 'Exported user list' AND resource = $1`, "1 accounts: Growth report "+tag); n != 1 {
		t.Errorf("the export is in the log once: %d", n)
	}
}

func TestTheExportCanBeOfTheRowsTicked(t *testing.T) {
	w, _ := world(t)
	admin, first, second := w.Person("admin", "", 0), w.Person("student", "", 0), w.Person("student", "", 0)
	other := w.Person("student", "", 0)
	export := func(ids string) (int, string) {
		body, _ := json.Marshal(map[string]any{"reason": "Checking these accounts"})
		return w.Raw(admin, httptest.NewRequest(http.MethodPost, usersPath+"export/?ids="+ids, bytes.NewReader(body)))
	}
	code, text := export(fmt.Sprintf("%d,%d", first, second))
	rows, err := csv.NewReader(strings.NewReader(text)).ReadAll()
	if code != http.StatusOK || err != nil || len(rows) != 3 || strings.Contains(text, fmt.Sprintf("U-%d,", other)) {
		t.Fatalf("a heading and the two ticked: %d %v %v", code, rows, err)
	}
	for _, bad := range []string{"x", "1%3B2", strings.Repeat("1,", 500) + "1"} {
		if code, _ := export(bad); code != http.StatusBadRequest {
			t.Errorf("ids %.10q is refused: %d", bad, code)
		}
	}
}

func TestTheFunnelCountsVisitsStepByStep(t *testing.T) {
	w, _ := world(t)
	admin := w.Person("admin", "", 0)
	figures := func() map[string]any {
		t.Helper()
		code, res := w.Call(admin, http.MethodGet, usersPath+"summary/?window=7d", nil)
		if code != http.StatusOK {
			t.Fatalf("summary: %d %v", code, res)
		}
		return res
	}
	count := func(res map[string]any, list string, i int) float64 {
		return res[list].([]any)[i].(map[string]any)["count"].(float64)
	}
	id := func(n int) string { return fmt.Sprintf("00000000-0000-4000-8000-%012d", int(admin)*10+n) }
	t.Cleanup(func() {
		_, _ = w.Pool.Exec(context.Background(), `DELETE FROM signup_journeys WHERE id::text = ANY($1)`, []string{id(1), id(2)})
	})
	was := figures()
	put := func(n int, body map[string]any, want int) {
		t.Helper()
		if code, res := w.Call(0, http.MethodPut, "/api/v1/signup-journeys/"+id(n)+"/", body); code != want {
			t.Fatalf("journey: %d %v", code, res)
		}
	}
	put(1, map[string]any{"source": "school_link"}, http.StatusNoContent)
	put(2, map[string]any{"source": "search"}, http.StatusNoContent)
	put(2, map[string]any{"role": "student", "started": true, "step": "claim_code"}, http.StatusNoContent)
	put(2, map[string]any{"step": "paying"}, http.StatusBadRequest)
	exec(t, w, `UPDATE signup_journeys SET step_at = now() - interval '2 hours' WHERE id::text = $1`, id(2))
	now := figures()
	if v := count(now, "funnel", 0) - count(was, "funnel", 0); v != 2 {
		t.Errorf("two visits: %v", v)
	}
	if v := count(now, "funnel", 1) - count(was, "funnel", 1); v != 1 {
		t.Errorf("one began: %v", v)
	}
	if v := count(now, "stops", 2) - count(was, "stops", 2); v != 1 {
		t.Errorf("one stopped at the claim code: %v", v)
	}
	put(2, map[string]any{"step": ""}, http.StatusNoContent)
	learner := w.Person("student", "", 0)
	exec(t, w, `UPDATE accounts_user SET email_verified = false WHERE id = $1`, learner)
	exec(t, w, `UPDATE signup_journeys SET user_id = $1, step = 'email_verification', step_at = now() WHERE id::text = $2`, learner, id(2))
	do(t, w, admin, learner, "verify-email", "Confirmed over the phone", http.StatusOK)
	done := figures()
	if v := count(done, "funnel", 2) - count(was, "funnel", 2); v != 1 {
		t.Errorf("confirming the address completes it: %v", v)
	}
	if v := count(done, "stops", 2) - count(was, "stops", 2); v != 1 {
		t.Errorf("the stop is still counted though they came back: %v", v)
	}
	if v := count(done, "channels", 3) - count(was, "channels", 3); v != 1 {
		t.Errorf("they came from a search: %v", v)
	}
}
