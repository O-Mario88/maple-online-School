package usergrowth_test

import (
	"bytes"
	"encoding/csv"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

const engagementPath = "/api/v1/command/engagement/"

// asked is what the analytics service was sent; the stand-in answers with a stickiness of 12.
type asked struct {
	Active  map[string]float64 `json:"active"`
	Week    map[string]any     `json:"week"`
	Study   [][2]float64       `json:"study"`
	Lessons map[string]float64 `json:"lessons"`
}

func analytics(t *testing.T) (*httptest.Server, *asked) {
	t.Helper()
	got := &asked{}
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		body, err := io.ReadAll(r.Body)
		if err != nil || json.Unmarshal(body, got) != nil {
			t.Errorf("counts: %v %s", err, body)
		}
		_, _ = io.WriteString(w, `{"stickiness": 12, "frequency": [], "products": [], "mastery": {"points": []}}`)
	}))
	t.Cleanup(srv.Close)
	return srv, got
}

// comes stores that a person was on Maple so many days before today (East Africa's), reading for some minutes.
func comes(t *testing.T, w *testkit.World, user int64, platform string, minutes int, days ...int) {
	t.Helper()
	for _, d := range days {
		exec(t, w, `INSERT INTO user_activity_days (user_id, day, platform, reading_min, reading_visits)
			VALUES ($1, (now() AT TIME ZONE 'Africa/Nairobi')::date - $2::int, $3, $4::int, CASE WHEN $4::int > 0 THEN 1 ELSE 0 END)`, user, d, platform, minutes)
	}
}

func engagementOf(t *testing.T, w *testkit.World, admin int64, query string) map[string]any {
	t.Helper()
	code, res := w.Call(admin, http.MethodGet, engagementPath+"?"+query, nil)
	if code != http.StatusOK {
		t.Fatalf("engagement %s: %d %v", query, code, res)
	}
	return res
}

func TestEngagementCountsPeopleByTheirDays(t *testing.T) {
	srv, sent := analytics(t)
	w, _ := worldWith(t, srv.URL)
	admin, school := w.Person("admin", "", 0), w.School("Engaged School")
	daily, weekly, monthly, lapsed := w.Person("student", "student", school), w.Person("student", "student", school), w.Person("teacher", "subject_teacher", school), w.Person("student", "student", school)
	comes(t, w, daily, "web", 30, 0, 1, 2, 3, 4, 5)
	comes(t, w, weekly, "android", 50, 7)
	comes(t, w, monthly, "ios", 0, 30)
	comes(t, w, lapsed, "web", 10, 8)
	at := fmt.Sprintf("window=30d&school=%d", school)
	res := engagementOf(t, w, admin, at)
	if res["daily"] != 1.0 || res["weekly"] != 2.0 || res["monthly"] != 4.0 {
		t.Errorf("today isn't over, so it doesn't count: %v %v %v", res["daily"], res["weekly"], res["monthly"])
	}
	trend := res["trend"].([]any)
	if last := trend[len(trend)-1].(map[string]any); len(trend) != 30 || last["day"] != res["through"] || last["monthly"] != 4.0 {
		t.Errorf("the trend ends on the last full day: %d %v", len(trend), last)
	}
	if first := trend[0].(map[string]any); first["daily"] != 1.0 || first["monthly"] != 1.0 {
		t.Errorf("the trend begins 30 days before: %v", first)
	}
	reading := res["products"].([]any)[0].(map[string]any)
	if reading["key"] != "reading" || reading["users"] != 3.0 {
		t.Errorf("three read: %v", reading)
	}
	if res["rates"].(map[string]any)["stickiness"] != 12.0 {
		t.Errorf("rates: %v", res["rates"])
	}
	if sent.Week["lapsed"] != 1.0 || sent.Week["person_days"] != 6.0 || fmt.Sprint(sent.Week["bands"]) != "[1 0 1]" {
		t.Errorf("the week: %v", sent.Week)
	}
	for query, want := range map[string]float64{"30d": 4, "7d": 2} {
		if engagementOf(t, w, admin, fmt.Sprintf("window=%s&school=%d", query, school)); sent.Active["window"] != want || sent.Active["monthly"] != 4 {
			t.Errorf("%s: a product is a share of who came in the period: %v, want %v", query, sent.Active, want)
		}
	}
	for query, want := range map[string]float64{"&role=teacher": 1, "&platform=web": 2, "&region=eu": 0, "&context=independent": 0} {
		if n := engagementOf(t, w, admin, at+query)["monthly"]; n != want {
			t.Errorf("%s: %v, want %v", query, n, want)
		}
	}
}

func TestEngagementStandsWithoutTheAnalyticsService(t *testing.T) {
	w, _ := worldWith(t, "")
	admin := w.Person("admin", "", 0)
	if res := engagementOf(t, w, admin, "window=7d"); res["rates"] != nil || len(res["trend"].([]any)) != 7 {
		t.Errorf("the counts are there and the rates aren't: %v", res["rates"])
	}
	for _, bad := range []string{"window=1y", "role=king", "region=moon", "school=x", "class=nursery", "platform=tv"} {
		if code, _ := w.Call(admin, http.MethodGet, engagementPath+"?"+bad, nil); code != http.StatusBadRequest {
			t.Errorf("%s: %d", bad, code)
		}
	}
	if code, _ := w.Call(w.Person("teacher", "", 0), http.MethodGet, engagementPath, nil); code != http.StatusForbidden {
		t.Errorf("only admins see it: %d", code)
	}
}

func TestTheAppReportsActivityAMinuteAtATime(t *testing.T) {
	w, _ := worldWith(t, "")
	learner := w.Person("student", "", 0)
	report := func(area, platform string, want int) {
		t.Helper()
		if code, res := w.Call(learner, http.MethodPut, "/api/v1/activity/", map[string]any{"area": area, "platform": platform}); code != want {
			t.Fatalf("report %s: %d %v", area, code, res)
		}
	}
	row := func() string {
		return one[string](t, w, `SELECT concat_ws(' ', platform, reading_min, reading_visits, video_min, video_visits, area) FROM user_activity_days WHERE user_id = $1`, learner)
	}
	later := func(by string) {
		exec(t, w, `UPDATE user_activity_days SET seen_at = seen_at - $2::interval WHERE user_id = $1`, learner, by)
	}
	report("reading", "web", http.StatusNoContent)
	report("reading", "android", http.StatusNoContent)
	if got := row(); got != "web 1 1 0 0 reading" {
		t.Errorf("two devices at once count one minute: %s", got)
	}
	later("1 minute")
	report("reading", "web", http.StatusNoContent)
	later("1 minute")
	report("video", "web", http.StatusNoContent)
	later("40 minutes")
	report("video", "web", http.StatusNoContent)
	later("1 minute")
	report("", "web", http.StatusNoContent)
	if got := row(); got != "web 2 1 2 2 " {
		t.Errorf("minutes and visits: %s", got)
	}
	// A whole school, or a phone company's customers, can share one address.
	for range 700 {
		report("", "web", http.StatusNoContent)
	}
	report("sleeping", "web", http.StatusBadRequest)
	report("reading", "fridge", http.StatusBadRequest)
	if code, _ := w.Call(0, http.MethodPut, "/api/v1/activity/", map[string]any{"area": "", "platform": "web"}); code != http.StatusUnauthorized {
		t.Errorf("only for someone signed in: %d", code)
	}
}

func TestTheEngagementExportHidesSmallGroups(t *testing.T) {
	srv, _ := analytics(t)
	w, _ := worldWith(t, srv.URL)
	admin, school := w.Person("admin", "", 0), w.School("Small School")
	comes(t, w, w.Person("student", "student", school), "web", 30, 1)
	reason := fmt.Sprintf("Board report %d", time.Now().UnixNano())
	export := func(reason string) (int, string) {
		body, _ := json.Marshal(map[string]any{"reason": reason})
		return w.Raw(admin, httptest.NewRequest(http.MethodPost, fmt.Sprintf("%sexport/?window=7d&school=%d", engagementPath, school), bytes.NewReader(body)))
	}
	if code, _ := export(""); code != http.StatusBadRequest {
		t.Errorf("a reason is needed: %d", code)
	}
	code, text := export(reason)
	rows, err := csv.NewReader(strings.NewReader(text)).ReadAll()
	if code != http.StatusOK || err != nil {
		t.Fatalf("export: %d %v %s", code, err, text)
	}
	for _, row := range rows[1:4] {
		if row[3] != "<5" {
			t.Errorf("one person isn't counted out loud: %v", row)
		}
	}
	if !strings.Contains(text, "Stickiness %,<5") {
		t.Errorf("nor are rates about them: %s", text)
	}
	if n := one[int](t, w, `SELECT count(*) FROM command_security_events WHERE action = 'Exported engagement report' AND resource LIKE '%' || $1`, reason); n != 1 {
		t.Errorf("logged once: %d", n)
	}
}
