package schoolperm_test

import (
	"context"
	"fmt"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/idempotency"
	"github.com/O-Mario88/maple-online-School/api/internal/schoolperm"
	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

type noPhotos struct{}

func (noPhotos) Links(context.Context, []int64) (map[int64]string, error) {
	return map[int64]string{}, nil
}

type page struct {
	world
	teacher, deputy int64
}

// setupPage mounts the Settings page's API behind the same chain as cmd/maple-api.
func setupPage(t *testing.T) page {
	w := testkit.New(t)
	p := page{world: world{w: w, ctx: context.Background()}}
	p.school = w.School("Settings Hill")
	p.other = w.School("Settings Valley")
	p.head = w.Person("teacher", "headteacher", p.school)
	p.deputy = w.Person("teacher", "deputy", p.school)
	p.teacher = w.Person("teacher", "class_teacher", p.school)
	p.bursar = w.Person("teacher", "registrar", p.school)
	p.otherHead = w.Person("teacher", "headteacher", p.other)
	t.Cleanup(func() {
		if _, err := w.Pool.Exec(context.Background(), `DELETE FROM fin_staff WHERE school_id = ANY($1)`, []int64{p.school, p.other}); err != nil {
			t.Errorf("cleanup fin_staff: %v", err)
		}
	})
	if _, err := w.Pool.Exec(p.ctx, `INSERT INTO fin_staff (school_id, user_id, profile) VALUES ($1, $2, 'bursar')`, p.school, p.bursar); err != nil {
		t.Fatal(err)
	}
	r := chi.NewRouter()
	w.Auth.Mount(r)
	signedIn := idempotency.New(w.Pool).After(schoolperm.NewGuard(w.Pool).After(w.Auth.RequireUser))
	schoolperm.NewHandler(w.Pool, noPhotos{}, signedIn).Mount(r)
	w.Router = r
	return p
}

func (p page) url(school int64, rest string) string {
	return fmt.Sprintf("/api/v1/schools/%d/settings/%s", school, rest)
}

func TestTheSettingsPageShowsThePeopleAndEverySwitch(t *testing.T) {
	p := setupPage(t)
	code, body := p.w.Call(p.head, http.MethodGet, p.url(p.school, ""), nil)
	if code != http.StatusOK {
		t.Fatalf("settings: %d %v", code, body)
	}
	people := body["people"].([]any)
	if len(people) != 4 {
		t.Fatalf("four people work here: %d", len(people))
	}
	var bursar map[string]any
	for _, x := range people {
		if m := x.(map[string]any); m["user"] == float64(p.bursar) {
			bursar = m
		}
	}
	if fmt.Sprint(bursar["positions"]) != "[registrar bursar]" || bursar["status"] != "active" {
		t.Errorf("the bursar holds a school role and a finance position: %v", bursar)
	}
	switches := body["switches"].(map[string]any)
	head := switches["headteacher"].(map[string]any)
	if s := head["finance.payments"].(map[string]any); s["on"] != false || !strings.Contains(s["locked"].(string), "Bursar") {
		t.Errorf("the head can't record payments, and the page says why: %v", s)
	}
	if s := head["settings.users"].(map[string]any); s["on"] != true || s["kept"] != true {
		t.Errorf("the Principal always manages users: %v", s)
	}
	if s := switches["bursar"].(map[string]any)["finance.chart"].(map[string]any); s["on"] != true || s["locked"] != "" {
		t.Errorf("the bursar's chart of accounts starts on: %v", s)
	}
	if len(body["permissions"].([]any)) != 21 || len(body["areas"].([]any)) != 6 {
		t.Errorf("21 switches in 6 areas: %d %d", len(body["permissions"].([]any)), len(body["areas"].([]any)))
	}
	if body["can_manage"] != true {
		t.Error("the head manages the school's people")
	}

	if code, _ := p.w.Call(p.teacher, http.MethodGet, p.url(p.school, ""), nil); code != http.StatusForbidden {
		t.Errorf("a class teacher opened Settings: %d", code)
	}
	if code, _ := p.w.Call(p.otherHead, http.MethodGet, p.url(p.school, ""), nil); code != http.StatusForbidden {
		t.Errorf("another school's head opened Settings: %d", code)
	}
}

func TestASwitchIsSavedLoggedAndRefusedOutsideItsCeiling(t *testing.T) {
	p := setupPage(t)
	put := func(who int64, position, permission string, on bool) (int, map[string]any) {
		return p.w.Call(who, http.MethodPut, p.url(p.school, "permissions/"), map[string]any{"position": position, "permission": permission, "on": on})
	}
	if code, body := put(p.head, "bursar", "finance.chart", false); code != http.StatusOK {
		t.Fatalf("turning off the bursar's chart of accounts: %d %v", code, body)
	}
	_, body := p.w.Call(p.head, http.MethodGet, p.url(p.school, ""), nil)
	if s := body["switches"].(map[string]any)["bursar"].(map[string]any)["finance.chart"].(map[string]any); s["on"] != false {
		t.Errorf("the switch reads back off: %v", s)
	}
	_, log := p.w.Call(p.head, http.MethodGet, p.url(p.school, "activity/"), nil)
	entries := log["results"].([]any)
	if len(entries) != 1 {
		t.Fatalf("one entry for the change: %v", entries)
	}
	if e := entries[0].(map[string]any); e["kind"] != "settings" || e["action"] != "Changed a permission" || e["detail"] != "Bursar: “Edit chart of accounts” off" {
		t.Errorf("the entry names the change: %v", e)
	}

	if code, body := put(p.head, "headteacher", "finance.payments", true); code != http.StatusConflict || !strings.Contains(fmt.Sprint(body["detail"]), "Bursar") {
		t.Errorf("giving the head the Bursar's work: %d %v", code, body)
	}
	if code, _ := put(p.head, "headteacher", "settings.users", false); code != http.StatusConflict {
		t.Errorf("switching off the Principal's Manage users: %d", code)
	}
	if code, _ := put(p.head, "nobody", "finance.chart", false); code != http.StatusBadRequest {
		t.Errorf("an unknown position: %d", code)
	}
	if code, _ := put(p.teacher, "bursar", "finance.chart", true); code != http.StatusForbidden {
		t.Errorf("a class teacher changed a switch: %d", code)
	}

	if code, _ := put(p.head, "deputy", "settings.users", false); code != http.StatusOK {
		t.Fatal("switching off the deputy's Manage users")
	}
	if code, body := p.w.Call(p.deputy, http.MethodGet, p.url(p.school, ""), nil); code != http.StatusForbidden || body["code"] != "switched_off" {
		t.Errorf("the deputy is kept out of Settings once switched off: %d %v", code, body)
	}
}

func TestTheActivityLogFiltersAndExports(t *testing.T) {
	p := setupPage(t)
	for _, e := range []schoolperm.Entry{
		{School: p.school, User: p.head, Kind: "records", Action: "Updated the timetable"},
		{School: p.school, User: p.bursar, Kind: "payments", Action: "Recorded a payment", IP: "41.220.15.8"},
		{School: p.school, Actor: "System", Kind: "logins", Action: "Login successful", Detail: "Test"},
		{School: p.other, User: p.otherHead, Kind: "records", Action: "Elsewhere"},
	} {
		if err := schoolperm.Record(p.ctx, p.w.Pool, e); err != nil {
			t.Fatal(err)
		}
	}
	count := func(query string) int {
		code, body := p.w.Call(p.head, http.MethodGet, p.url(p.school, "activity/"+query), nil)
		if code != http.StatusOK {
			t.Fatalf("activity %s: %d %v", query, code, body)
		}
		return len(body["results"].([]any))
	}
	if n := count(""); n != 3 {
		t.Errorf("the school's entries only: %d", n)
	}
	if n := count("?kind=payments"); n != 1 {
		t.Errorf("payments: %d", n)
	}
	if n := count(fmt.Sprintf("?user=%d", p.head)); n != 1 {
		t.Errorf("the head's entries: %d", n)
	}
	if n := count("?from=2099-01-01"); n != 0 {
		t.Errorf("nothing in the future: %d", n)
	}
	if code, _ := p.w.Call(p.head, http.MethodGet, p.url(p.school, "activity/?from=yesterday"), nil); code != http.StatusBadRequest {
		t.Errorf("a date that isn't one: %d", code)
	}
	req, _ := http.NewRequest(http.MethodGet, p.url(p.school, "activity.csv"), nil)
	code, csv := p.w.Raw(p.head, req)
	if code != http.StatusOK || !strings.HasPrefix(csv, "When,User,Action,Details,IP Address\n") || strings.Count(csv, "\n") != 4 || !strings.Contains(csv, "41.220.15.8") {
		t.Errorf("the log exports: %d %q", code, csv)
	}
	req, _ = http.NewRequest(http.MethodGet, p.url(p.school, "people.csv"), nil)
	if code, csv := p.w.Raw(p.head, req); code != http.StatusOK || strings.Count(csv, "\n") != 5 {
		t.Errorf("the people export: %d %q", code, csv)
	}
}

func TestRemovingAPersonKeepsALeader(t *testing.T) {
	p := setupPage(t)
	var teacherMembership, headMembership int64
	if err := p.w.Pool.QueryRow(p.ctx, `SELECT
			(SELECT id FROM institutions_institutionmembership WHERE user_id = $1),
			(SELECT id FROM institutions_institutionmembership WHERE user_id = $2)`, p.teacher, p.head).Scan(&teacherMembership, &headMembership); err != nil {
		t.Fatal(err)
	}
	if code, body := p.w.Call(p.head, http.MethodDelete, p.url(p.school, fmt.Sprintf("people/%d/", teacherMembership)), nil); code != http.StatusOK {
		t.Fatalf("removing a teacher: %d %v", code, body)
	}
	_, body := p.w.Call(p.head, http.MethodGet, p.url(p.school, ""), nil)
	if n := len(body["people"].([]any)); n != 3 {
		t.Errorf("three people left: %d", n)
	}
	if _, err := p.w.Pool.Exec(p.ctx, `DELETE FROM institutions_institutionmembership WHERE user_id = $1`, p.deputy); err != nil {
		t.Fatal(err)
	}
	if code, _ := p.w.Call(p.head, http.MethodDelete, p.url(p.school, fmt.Sprintf("people/%d/", headMembership)), nil); code != http.StatusConflict {
		t.Errorf("removing the last leader: %d", code)
	}
	if code, _ := p.w.Call(p.otherHead, http.MethodDelete, p.url(p.school, fmt.Sprintf("people/%d/", headMembership)), nil); code != http.StatusForbidden {
		t.Errorf("another school's head removed someone: %d", code)
	}
}

func TestStaffSignInsAreLoggedAtTheirSchool(t *testing.T) {
	p := setupPage(t)
	schoolperm.SignedIn(p.w.Pool)(p.ctx, p.head, "41.220.15.8")
	schoolperm.SignedIn(p.w.Pool)(p.ctx, p.w.Person("student", "student", p.school), "41.220.15.9")
	_, log := p.w.Call(p.head, http.MethodGet, p.url(p.school, "activity/?kind=logins"), nil)
	entries := log["results"].([]any)
	if len(entries) != 1 {
		t.Fatalf("one staff sign-in: %v", entries)
	}
	if e := entries[0].(map[string]any); e["user"] != "System" || e["action"] != "Login successful" || e["ip"] != "41.220.15.8" {
		t.Errorf("the sign-in entry: %v", e)
	}
	_, body := p.w.Call(p.head, http.MethodGet, p.url(p.school, ""), nil)
	for _, x := range body["people"].([]any) {
		if m := x.(map[string]any); m["user"] == float64(p.head) && m["last_login"] == nil {
			t.Error("the head's last sign-in is kept")
		}
	}
}

func TestSystemSettingsAreTheSchoolsOwn(t *testing.T) {
	p := setupPage(t)
	_, body := p.w.Call(p.head, http.MethodGet, p.url(p.school, ""), nil)
	sys := body["system"].(map[string]any)
	if sys["time_zone"] != "Africa/Kampala" || sys["time_zone_label"] != "East Africa Time (UTC+3)" || fmt.Sprint(sys["languages"]) != "[]" || sys["retention_years"] != float64(7) {
		t.Errorf("a school starts on Maple's defaults: %v", sys)
	}
	put := func(body map[string]any) (int, map[string]any) {
		return p.w.Call(p.head, http.MethodPut, p.url(p.school, "system/"), body)
	}
	if code, out := put(map[string]any{"languages": []string{" English ", "Luganda"}, "time_zone": "Africa/Kampala", "retention_years": 7}); code != http.StatusOK {
		t.Fatalf("saving: %d %v", code, out)
	}
	_, body = p.w.Call(p.head, http.MethodGet, p.url(p.school, ""), nil)
	if sys := body["system"].(map[string]any); fmt.Sprint(sys["languages"]) != "[English Luganda]" {
		t.Errorf("the languages read back trimmed: %v", sys)
	}
	for _, bad := range []map[string]any{
		{"languages": []string{"English"}, "time_zone": "Africa/Kampala", "retention_years": 0},
		{"languages": []string{""}, "time_zone": "Africa/Kampala", "retention_years": 7},
		{"languages": []string{"English"}, "time_zone": "Europe/London", "retention_years": 7},
	} {
		if code, _ := put(bad); code != http.StatusBadRequest {
			t.Errorf("%v saved: %d", bad, code)
		}
	}
	_, log := p.w.Call(p.head, http.MethodGet, p.url(p.school, "activity/?kind=settings"), nil)
	if e := log["results"].([]any); len(e) != 1 || e[0].(map[string]any)["action"] != "Changed system settings" {
		t.Errorf("the change is logged once: %v", e)
	}
	if code, _ := p.w.Call(p.teacher, http.MethodPut, p.url(p.school, "system/"), map[string]any{"languages": []string{}, "time_zone": "Africa/Kampala", "retention_years": 7}); code != http.StatusForbidden {
		t.Errorf("a teacher changed system settings: %d", code)
	}
}

func TestAnInvitedPersonShowsWhenTheyWereInvited(t *testing.T) {
	p := setupPage(t)
	invited := p.w.Person("teacher", "class_teacher", p.school)
	if _, err := p.w.Pool.Exec(p.ctx, `UPDATE institutions_institutionmembership SET status = 'pending', joined_at = '2026-10-15T09:00:00+03:00' WHERE user_id = $1`, invited); err != nil {
		t.Fatal(err)
	}
	_, body := p.w.Call(p.head, http.MethodGet, p.url(p.school, ""), nil)
	for _, x := range body["people"].([]any) {
		if m := x.(map[string]any); m["user"] == float64(invited) && (m["status"] != "pending" || !sameInstant(m["since"], "2026-10-15T06:00:00Z")) {
			t.Errorf("the invited teacher: %v", m)
		}
	}
}

func TestAnEntryCanCarryWhenItHappened(t *testing.T) {
	p := setupPage(t)
	at := time.Date(2026, 10, 18, 7, 24, 0, 0, time.UTC)
	if err := schoolperm.Record(p.ctx, p.w.Pool, schoolperm.Entry{School: p.school, Actor: "System", Kind: "logins", Action: "Login successful"}); err != nil {
		t.Fatal(err)
	}
	if err := schoolperm.Record(p.ctx, p.w.Pool, schoolperm.Entry{School: p.school, Actor: "Mary N.", Kind: "records", Action: "Updated student record", At: at}); err != nil {
		t.Fatal(err)
	}
	_, log := p.w.Call(p.head, http.MethodGet, p.url(p.school, "activity/"), nil)
	rows := log["results"].([]any)
	if e := rows[len(rows)-1].(map[string]any); !sameInstant(e["at"], "2026-10-18T07:24:00Z") {
		t.Errorf("an earlier entry written later lists by its time: %v", rows)
	}
	if bad, err := schoolperm.VerifyChain(p.ctx, p.w.Pool, p.school); err != nil || bad != 0 {
		t.Errorf("the chain holds: %d %v", bad, err)
	}
}

func sameInstant(got any, want string) bool {
	g, err := time.Parse(time.RFC3339Nano, fmt.Sprint(got))
	w, _ := time.Parse(time.RFC3339, want)
	return err == nil && g.Equal(w)
}
