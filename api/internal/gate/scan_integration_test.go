package gate_test

import (
	"fmt"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/gate"
	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

var badgeKey = []byte("the badge key for the gate tests, 32+")

// gateDay is yesterday at a school whose learners are due at 7:30: Ann and Ben in Primary 4A, Cal whose badge was
// revoked, a teacher with a Primary 4A lesson at 8:40, Ann's parent, and a learner from another school.
type gateDay struct {
	*testkit.World
	id, head, teacher, ann, ben, cal, parent, stranger, otherSchool int64
	day                                                             time.Time
	kampala                                                         *time.Location
}

func gateSetup(t *testing.T) gateDay {
	t.Helper()
	w := testkit.New(t)
	r := chi.NewRouter()
	w.Auth.Mount(r)
	gate.NewHandler(w.Pool, noPhotos{}, w.Auth.RequireUser, badgeKey).Mount(r)
	w.Router = r
	g := gateDay{World: w}
	g.kampala, _ = time.LoadLocation("Africa/Kampala")
	now := time.Now().In(g.kampala)
	g.day = time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, g.kampala).AddDate(0, 0, -1)
	g.id = w.School("Scan School")
	term := w.Term(g.id)
	g.head = w.Person("teacher", "headteacher", g.id)
	g.teacher = w.Person("teacher", "subject_teacher", g.id)
	g.ann = w.Person("student", "student", g.id)
	g.ben = w.Person("student", "student", g.id)
	g.cal = w.Person("student", "student", g.id)
	g.parent = w.Person("parent", "", 0)
	w.LinkParent(g.parent, g.ann, "approved")
	g.otherSchool = w.School("Other School")
	g.stranger = w.Person("student", "student", g.otherSchool)
	for id, name := range map[int64]string{g.ann: "Ann Akello", g.ben: "Ben Bosa", g.cal: "Cal Cato", g.teacher: "Tom Teacher"} {
		exec(t, w, `UPDATE accounts_user SET full_name = $2 WHERE id = $1`, id, name)
	}
	class := w.Class(g.id, g.teacher)
	exec(t, w, `UPDATE classes_class SET title = 'Primary 4A' WHERE id = $1`, class)
	for _, s := range []int64{g.ann, g.ben, g.cal} {
		w.Enrol(class, s)
	}
	exec(t, w, `INSERT INTO school_gate_hours (school_id, students_due) VALUES ($1, '07:30')`, g.id)
	exec(t, w, `INSERT INTO school_badges (school_id, person_id, revoked_at, revoked_reason) VALUES ($1, $2, now() - interval '3 days', 'Lost badge')`, g.id, g.cal)
	dow := (int(g.day.Weekday()) + 6) % 7
	exec(t, w, `INSERT INTO scheduling_timetableslot (institution_id, term_id, assigned_class_id, day_of_week, start_time, end_time, teacher_id, is_active, is_draft)
		VALUES ($1, $2, $3, $4, '08:40', '09:20', $5, true, false)`, g.id, term, class, dow, g.teacher)
	return g
}

func (g gateDay) badge(person int64, version int32) string {
	return gate.EncodeBadge(badgeKey, gate.Badge{School: g.id, Person: person, Version: version})
}

func (g gateDay) at(clock string) string {
	t, _ := time.ParseInLocation("15:04", clock, g.kampala)
	return g.day.Add(time.Duration(t.Hour())*time.Hour + time.Duration(t.Minute())*time.Minute).Format(time.RFC3339)
}

func (g gateDay) scan(t *testing.T, user int64, body map[string]any) (int, map[string]any) {
	t.Helper()
	return g.Call(user, http.MethodPost, fmt.Sprintf("/api/v1/schools/%d/scanner/scans/", g.id), body)
}

func (g gateDay) count(t *testing.T, query string, args ...any) int {
	t.Helper()
	var n int
	if err := g.Pool.QueryRow(t.Context(), query, args...).Scan(&n); err != nil {
		t.Fatal(err)
	}
	return n
}

func want(t *testing.T, got map[string]any, result, message string) {
	t.Helper()
	if got["result"] != result || got["message"] != message {
		t.Errorf("got %v %q, want %v %q", got["result"], got["message"], result, message)
	}
}

func TestTheGateScannerRecordsEachScanAndTellsTheFamily(t *testing.T) {
	g := gateSetup(t)
	day := g.day.Format(time.DateOnly)

	code, r := g.scan(t, g.head, map[string]any{"code": g.badge(g.ann, 1), "mode": "entry", "client_key": "ann-entry-1", "scanned_at": g.at("07:10")})
	if code != http.StatusOK {
		t.Fatalf("scan: %d %v", code, r)
	}
	want(t, r, "ok", "On time • Parent notified")
	person, _ := r["person"].(map[string]any)
	if person["name"] != "Ann Akello" || person["detail"] != "Primary 4A • Student" || person["role"] != "student" {
		t.Errorf("person = %v", person)
	}
	if g.count(t, `SELECT count(*) FROM attendance_dailyregister WHERE student_id = $1 AND record_date = $2::date AND status = 'present'`, g.ann, day) != 1 {
		t.Error("Ann's register was not marked present from the gate")
	}
	if g.Notes(g.parent, "attendance") != 1 {
		t.Error("Ann's parent was not told she came in")
	}

	// The same scan sent again (an offline scanner syncing) changes nothing.
	_, again := g.scan(t, g.head, map[string]any{"code": g.badge(g.ann, 1), "mode": "entry", "client_key": "ann-entry-1", "scanned_at": g.at("07:10")})
	if again["result"] != "ok" || again["duplicate"] != true {
		t.Errorf("resent scan = %v", again)
	}
	// Scanning the badge again later isn't counted twice.
	_, twice := g.scan(t, g.head, map[string]any{"code": g.badge(g.ann, 1), "mode": "entry", "client_key": "ann-entry-2", "scanned_at": g.at("07:20")})
	want(t, twice, "ok", "Already scanned for gate entry at 7:10 AM • Not counted twice")
	if g.count(t, `SELECT count(*) FROM school_gate_scans WHERE person_id = $1`, g.ann) != 1 || g.Notes(g.parent, "attendance") != 1 {
		t.Error("a repeated scan was recorded or told the family again")
	}

	_, late := g.scan(t, g.head, map[string]any{"code": g.badge(g.ben, 1), "mode": "entry", "client_key": "ben-entry", "scanned_at": g.at("07:45")})
	want(t, late, "late", "Late by 15 min • Parent alerted")
	if g.count(t, `SELECT count(*) FROM school_attendance_notices WHERE school_id = $1 AND kind = 'late' AND audience = 'parent' AND title = 'Ben Bosa – Late'`, g.id) != 1 {
		t.Error("Ben's late arrival raised no alert")
	}
	if g.count(t, `SELECT count(*) FROM attendance_dailyregister WHERE student_id = $1 AND status = 'late'`, g.ben) != 1 {
		t.Error("Ben's register was not marked late")
	}

	_, revoked := g.scan(t, g.head, map[string]any{"code": g.badge(g.cal, 1), "mode": "entry", "client_key": "cal-entry", "scanned_at": g.at("07:00")})
	if revoked["result"] != "denied" || !strings.HasPrefix(revoked["message"].(string), "Badge revoked on ") {
		t.Errorf("revoked badge = %v", revoked)
	}
	exec(t, g.World, `INSERT INTO school_badges (school_id, person_id, version) VALUES ($1, $2, 2)`, g.id, g.ben)
	_, replaced := g.scan(t, g.head, map[string]any{"code": g.badge(g.ben, 1), "mode": "exit", "client_key": "ben-old-badge", "scanned_at": g.at("16:40")})
	want(t, replaced, "denied", "This badge was replaced • Use the newest badge")

	foreign := gate.EncodeBadge(badgeKey, gate.Badge{School: g.otherSchool, Person: g.stranger, Version: 1})
	for key, c := range map[string]string{"other-school": foreign, "not-a-badge": "https://example.com/x"} {
		_, refused := g.scan(t, g.head, map[string]any{"code": c, "mode": "entry", "client_key": key, "scanned_at": g.at("07:05")})
		if refused["result"] != "denied" || refused["person"] != nil {
			t.Errorf("%s = %v", key, refused)
		}
	}
	if g.count(t, `SELECT count(*) FROM school_gate_scans WHERE person_id = $1`, g.stranger) != 0 {
		t.Error("another school's badge was recorded here")
	}

	_, lesson := g.scan(t, g.teacher, map[string]any{"code": g.badge(g.teacher, 1), "mode": "lesson", "client_key": "tom-lesson", "scanned_at": g.at("08:46")})
	want(t, lesson, "late", "Primary 4A started 8:46 AM (6 min late)")
	_, pupil := g.scan(t, g.teacher, map[string]any{"code": g.badge(g.ann, 1), "mode": "lesson", "client_key": "ann-lesson", "scanned_at": g.at("08:41")})
	want(t, pupil, "ok", "Marked present in Primary 4A")

	// Manual check-in needs a reason, which is kept.
	if code, _ := g.scan(t, g.head, map[string]any{"person": g.ben, "mode": "exit", "client_key": "ben-manual-x", "scanned_at": g.at("14:00")}); code != http.StatusBadRequest {
		t.Errorf("manual check-in without a reason: %d", code)
	}
	_, manual := g.scan(t, g.head, map[string]any{"person": g.ben, "mode": "exit", "reason": "Badge left at home", "client_key": "ben-manual", "scanned_at": g.at("14:00")})
	want(t, manual, "late", "Manual check-in • Leaving before 4:30 PM • No early-departure note • Parent alerted")
	if g.count(t, `SELECT count(*) FROM school_gate_scans WHERE person_id = $1 AND manual_reason = 'Badge left at home'`, g.ben) != 1 {
		t.Error("the manual check-in's reason was not kept")
	}

	if code, _ := g.scan(t, g.ann, map[string]any{"code": g.badge(g.ben, 2), "mode": "entry", "client_key": "ann-scans", "scanned_at": g.at("07:00")}); code != http.StatusForbidden {
		t.Errorf("a learner scanned a badge: %d", code)
	}
	if code, _ := g.scan(t, g.head, map[string]any{"code": g.badge(g.ben, 2), "mode": "entry", "client_key": "too-old", "scanned_at": g.day.AddDate(0, 0, -5).Format(time.RFC3339)}); code != http.StatusBadRequest {
		t.Errorf("a scan from five days ago: %d", code)
	}
}

func TestTheScannerShowsItsDayAndFindsPeopleAndBadges(t *testing.T) {
	g := gateSetup(t)
	g.scan(t, g.head, map[string]any{"code": g.badge(g.ann, 1), "mode": "entry", "client_key": "today-ann"})
	code, s := g.Call(g.head, http.MethodGet, fmt.Sprintf("/api/v1/schools/%d/scanner/", g.id), nil)
	if name, _ := s["school"].(string); code != http.StatusOK || !strings.HasPrefix(name, "Scan School") {
		t.Fatalf("scanner: %d %v", code, s)
	}
	recent, _ := s["recent"].([]any)
	if len(recent) != 1 || recent[0].(map[string]any)["name"] != "Ann Akello" {
		t.Errorf("recent = %v", recent)
	}
	if n := num(t, s, "today", "ok") + num(t, s, "today", "late"); n != 1 {
		t.Errorf("today's counted scans = %v", n)
	}

	_, found := g.Call(g.head, http.MethodGet, fmt.Sprintf("/api/v1/schools/%d/scanner/people/?q=ann", g.id), nil)
	people, _ := found["results"].([]any)
	if len(people) != 1 || people[0].(map[string]any)["name"] != "Ann Akello" {
		t.Errorf("people = %v", found)
	}

	code, b := g.Call(g.head, http.MethodGet, fmt.Sprintf("/api/v1/schools/%d/badges/", g.id), nil)
	badges, _ := b["results"].([]any)
	if code != http.StatusOK || len(badges) != 4 {
		t.Fatalf("badges: %d %v", code, b)
	}
	for _, x := range badges {
		row := x.(map[string]any)
		if row["name"] == "Cal Cato" {
			t.Error("a revoked badge was printed")
		}
		if _, err := gate.DecodeBadge(badgeKey, row["code"].(string)); err != nil {
			t.Errorf("%v: %v", row["name"], err)
		}
	}
	if code, _ := g.Call(g.teacher, http.MethodGet, fmt.Sprintf("/api/v1/schools/%d/badges/", g.id), nil); code != http.StatusForbidden {
		t.Errorf("a subject teacher printed badges: %d", code)
	}
}

// Audit A70: a scan after the term is closed is kept and told, and leaves the closed term's register alone.
func TestAScanLeavesAClosedTermsRegisterAlone(t *testing.T) {
	g := gateSetup(t)
	exec(t, g.World, `UPDATE scheduling_academicterm SET closed_at = now() WHERE institution_id = $1`, g.id)
	code, r := g.scan(t, g.head, map[string]any{"code": g.badge(g.ann, 1), "mode": "entry", "client_key": "ann-closed", "scanned_at": g.at("07:10")})
	if code != http.StatusOK || r["result"] != "ok" {
		t.Fatalf("scan: %d %v", code, r)
	}
	if n := g.count(t, `SELECT count(*) FROM attendance_dailyregister WHERE student_id = $1`, g.ann); n != 0 {
		t.Errorf("%d register marks", n)
	}
}
