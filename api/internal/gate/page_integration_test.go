package gate_test

import (
	"context"
	"fmt"
	"net/http"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/gate"
	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

type noPhotos struct{}

func (noPhotos) Links(_ context.Context, _ []int64) (map[int64]string, error) {
	return map[int64]string{}, nil
}

func exec(t *testing.T, w *testkit.World, query string, args ...any) {
	t.Helper()
	if _, err := w.Pool.Exec(t.Context(), query, args...); err != nil {
		t.Fatal(err)
	}
}

// school is a school's day: two learners in a P4 class (one present, one late and refused at first), a teacher who
// came in late and one on leave, a lesson check each, notices, and figures brought forward for today and a week ago.
type school struct {
	*testkit.World
	id, head, teacher, away, ann, ben int64
	today, weekAgo                    string
}

func setup(t *testing.T) school {
	t.Helper()
	w := testkit.New(t)
	r := chi.NewRouter()
	w.Auth.Mount(r)
	gate.NewHandler(w.Pool, noPhotos{}, w.Auth.RequireUser, badgeKey).Mount(r)
	w.Router = r
	s := school{World: w}
	kampala, _ := time.LoadLocation("Africa/Kampala")
	now := time.Now().In(kampala)
	s.today, s.weekAgo = now.Format(time.DateOnly), now.AddDate(0, 0, -7).Format(time.DateOnly)
	s.id = w.School("Gate School")
	term := w.Term(s.id)
	s.head = w.Person("teacher", "headteacher", s.id)
	s.teacher = w.Person("teacher", "subject_teacher", s.id)
	s.away = w.Person("teacher", "class_teacher", s.id)
	s.ann = w.Person("student", "student", s.id)
	s.ben = w.Person("student", "student", s.id)
	exec(t, w, `UPDATE accounts_user SET full_name = 'Ann Akello' WHERE id = $1`, s.ann)
	for id, name := range map[int64]string{s.head: "Hope Head", s.teacher: "Tom Teacher", s.away: "Amy Away"} {
		exec(t, w, `UPDATE accounts_user SET full_name = $2 WHERE id = $1`, id, name)
	}
	class := w.Class(s.id, s.away)
	exec(t, w, `UPDATE classes_class SET title = 'Primary 4A', class_level_id = $2 WHERE id = $1`, class, w.ClassLevelNamed("P4"))
	w.Enrol(class, s.ann)
	w.Enrol(class, s.ben)
	for student, status := range map[int64]string{s.ann: "present", s.ben: "late"} {
		exec(t, w, `INSERT INTO attendance_dailyregister (record_date, status, created_at, institution_id, student_id, term_id)
			VALUES ($1::date, $2, now(), $3, $4, $5)`, s.today, status, s.id, student, term)
	}
	scan := func(person int64, role, mode, result, at, key string) {
		exec(t, w, `INSERT INTO school_gate_scans (school_id, person_id, person_role, mode, result, scanned_at, client_key)
			VALUES ($1, $2, $3, $4, $5, ($6::date + $7::time) AT TIME ZONE 'Africa/Kampala', $8)`,
			s.id, person, role, mode, result, s.today, at, key+"-"+fmt.Sprint(s.id))
	}
	scan(s.ann, "student", "entry", "ok", "07:10", "ann-in")
	scan(s.ben, "student", "entry", "denied", "07:20", "ben-refused")
	scan(s.ben, "student", "entry", "late", "07:40", "ben-in")
	scan(s.teacher, "teacher", "entry", "late", "07:45", "tea-in")
	scan(s.ann, "student", "lesson", "ok", "08:40", "ann-lesson")
	scan(s.teacher, "teacher", "lesson", "ok", "08:41", "tea-lesson")
	scan(s.ann, "student", "exit", "ok", "16:30", "ann-out")
	exec(t, w, `INSERT INTO school_staff_leave (school_id, teacher_id, starts_on, ends_on, reason) VALUES ($1, $2, $3::date - 1, $3::date + 1, 'Approved leave')`,
		s.id, s.away, s.today)
	notice := func(audience, kind, title, at string) {
		exec(t, w, `INSERT INTO school_attendance_notices (school_id, audience, kind, title, sent_at)
			VALUES ($1, $2, $3, $4, ($5::date + $6::time) AT TIME ZONE 'Africa/Kampala')`, s.id, audience, kind, title, s.today, at)
	}
	notice("teacher", "leave", "1 teacher on approved leave today", "06:00")
	notice("parent", "late", "Ben – Late", "07:40")
	notice("teacher", "lesson", "No lesson check-in", "09:45")
	notice("office", "late", "1 student arrived late this morning", "07:50")
	notice("school", "update", "Attendance update", "10:00")
	bring := func(day, measure string, amount int64) {
		exec(t, w, `INSERT INTO school_brought_forward (school_id, page, measure, term_id, amount) VALUES ($1, 'attendance', $2, $3, $4)`,
			s.id, "day:"+day+":"+measure, term, amount)
	}
	bring(s.today, "students_total", 98)
	bring(s.today, "students_present", 89)
	bring(s.today, "grade:Primary 4:enrolled", 8)
	bring(s.today, "grade:Primary 5:enrolled", 50)
	bring(s.today, "grade:Primary 5:present", 45)
	bring(s.today, "bus_in", 12)
	bring(s.today, "parent_notices", 27)
	bring(s.weekAgo, "students_total", 100)
	bring(s.weekAgo, "students_present", 80)
	bring(s.weekAgo, "students_in", 40)
	bring(s.weekAgo, "incidents", 3)
	return s
}

func (s school) page(t *testing.T, user int64, query string) (int, map[string]any) {
	t.Helper()
	return s.Call(user, http.MethodGet, fmt.Sprintf("/api/v1/schools/%d/attendance/%s", s.id, query), nil)
}

func num(t *testing.T, m map[string]any, path ...string) float64 {
	t.Helper()
	var v any = m
	for _, k := range path {
		obj, ok := v.(map[string]any)
		if !ok {
			t.Fatalf("%v: no %s in %v", path, k, v)
		}
		v = obj[k]
	}
	n, ok := v.(float64)
	if !ok {
		t.Fatalf("%v: %v is not a number", path, v)
	}
	return n
}

func TestTheDayAddsTheRecordsToWhatWasBroughtForward(t *testing.T) {
	s := setup(t)
	code, p := s.page(t, s.head, "")
	if code != http.StatusOK {
		t.Fatalf("attendance page: %d %v", code, p)
	}
	if p["date"] != s.today {
		t.Errorf("the page opens on today: %v", p["date"])
	}
	// Learners: two records and 98 brought forward; 1 present on the register and 89 brought forward.
	if num(t, p, "students", "total") != 100 || num(t, p, "students", "present") != 90 || num(t, p, "students", "late") != 1 {
		t.Errorf("learners: %v", p["students"])
	}
	// Teachers: the late one, the one on leave, and the headteacher who has not come in.
	if num(t, p, "teachers", "total") != 3 || num(t, p, "teachers", "late") != 1 || num(t, p, "teachers", "on_leave") != 1 || num(t, p, "teachers", "absent") != 1 {
		t.Errorf("teachers: %v", p["teachers"])
	}
	// A refused badge is no check-in; both learners came in, one on time.
	if num(t, p, "gate", "entries") != 3 || num(t, p, "gate", "exits") != 1 || num(t, p, "gate", "on_campus") != 2 || num(t, p, "gate", "bus_arrivals") != 12 {
		t.Errorf("gate: %v", p["gate"])
	}
	if num(t, p, "check_ins") != 3 {
		t.Errorf("people checked in anywhere: %v", p["check_ins"])
	}
	// Gate rate: 2 learners came through the gate of the 90 present; a week ago 40 of 80.
	if num(t, p, "gate_rate", "now") != 2.2 || num(t, p, "gate_rate", "before") != 50 {
		t.Errorf("gate rate: %v", p["gate_rate"])
	}
	if num(t, p, "punctuality", "students", "now") != 50 || num(t, p, "punctuality", "teachers", "now") != 100 {
		t.Errorf("punctuality: the learners' first gate scans, the teachers' lesson starts: %v", p["punctuality"])
	}
	if num(t, p, "insights", "clocked_out", "now") != 50 || num(t, p, "insights", "lesson", "now") != 100 ||
		num(t, p, "insights", "incidents", "now") != 0 || num(t, p, "insights", "incidents", "before") != 3 {
		t.Errorf("insights: %v", p["insights"])
	}
	trend := p["trend"].([]any)
	if len(trend) != 5 || trend[4].(map[string]any)["date"] != s.today || trend[3].(map[string]any)["students"] != 78.4 {
		t.Errorf("five weekly points ending today; a week ago 80 present of 102 (the school's 2 learners and 100 brought forward): %v", trend)
	}
	grades := p["grades"].([]any)
	first := grades[0].(map[string]any)
	if len(grades) != 2 || first["grade"] != "Primary 4" || first["enrolled"] != 10.0 || first["present"] != 1.0 || first["late"] != 1.0 ||
		grades[1].(map[string]any)["present"] != 45.0 {
		t.Errorf("grades in order, records and brought forward: %v", grades)
	}
	live := p["live"].([]any)
	last := live[0].(map[string]any)
	if last["name"] != "Ann Akello" || last["mode"] != "exit" || last["place"] != "Primary 4A" {
		t.Errorf("the latest gate scan first, with the learner's home class: %v", live)
	}
	var alerts, sentTo []string
	for _, a := range p["alerts"].([]any) {
		alerts = append(alerts, a.(map[string]any)["title"].(string))
		sentTo = append(sentTo, a.(map[string]any)["audience"].(string))
	}
	if fmt.Sprint(sentTo) != "[office parent teacher teacher]" {
		t.Errorf("each alert says who it went to: %v", sentTo)
	}
	var staff []string
	for _, m := range p["staff"].([]any) {
		row := m.(map[string]any)
		staff = append(staff, fmt.Sprintf("%v %v %v", row["name"], row["status"], row["arrived"] != nil))
	}
	if fmt.Sprint(staff) != "[Amy Away leave false Hope Head not_in false Tom Teacher late true]" {
		t.Errorf("every teacher with their arrival or leave, by name: %v", staff)
	}
	if fmt.Sprint(alerts) != "[1 student arrived late this morning Ben – Late No lesson check-in 1 teacher on approved leave today]" {
		t.Errorf("learners' exceptions first, newest first, then staff: %v", alerts)
	}
	if num(t, p, "comms", "parents") != 28 || num(t, p, "comms", "teachers") != 2 || p["comms"].(map[string]any)["announcement"] != "Attendance update" {
		t.Errorf("communication: %v", p["comms"])
	}
}

func TestAnotherDayHoldsItsOwnFiguresAndOnlyLeadersSeeThePage(t *testing.T) {
	s := setup(t)
	_, p := s.page(t, s.head, "?date="+s.weekAgo)
	if num(t, p, "students", "present") != 80 || num(t, p, "gate", "entries") != 0 {
		t.Errorf("a week ago: %v %v", p["students"], p["gate"])
	}
	if code, _ := s.page(t, s.head, "?date=tomorrow"); code != http.StatusBadRequest {
		t.Errorf("a day that is not a date: %d", code)
	}
	if code, _ := s.page(t, s.teacher, ""); code != http.StatusForbidden {
		t.Errorf("a teacher: %d", code)
	}
	other := s.School("Other School")
	if code, _ := s.Call(s.head, http.MethodGet, fmt.Sprintf("/api/v1/schools/%d/attendance/", other), nil); code != http.StatusForbidden {
		t.Errorf("another school: %d", code)
	}
}

// With no register taken and nobody through the gate, nothing is known of the day: no rate, and nobody is called absent.
func TestADayWithNothingRecordedHasNoRateAndNobodyAbsent(t *testing.T) {
	s := setup(t)
	quiet := time.Now().AddDate(0, 0, -3).Format(time.DateOnly)
	code, p := s.page(t, s.head, "?date="+quiet)
	if code != http.StatusOK {
		t.Fatalf("a quiet day: %d %v", code, p)
	}
	if num(t, p, "teachers", "absent") != 0 || num(t, p, "insights", "absent") != 0 {
		t.Errorf("nobody was seen, so nobody is known to be absent: %v %v", p["teachers"], p["insights"])
	}
	last := p["trend"].([]any)[4].(map[string]any)
	if last["students"] != nil || last["teachers"] != nil {
		t.Errorf("a rate with nothing behind it: %v", last)
	}
}
