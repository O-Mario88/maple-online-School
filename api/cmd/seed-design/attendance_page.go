package main

// Attendance & QR Access's sample (school admin › Attendance) at Kampala Hill School, for the day the database is
// seeded. The records the sample names go in as records: the morning's three gate scans in Live Gate Activity (with
// the teacher Mr. James Otim, his Mathematics class and the faces), the two teachers on approved leave, and the
// day's alerts and its announcement. Everything else the sample shows (1,248 learners, 87 teachers, the gate's
// counts, the rates and their change from a week ago, the four weeks' trend and the grades) is brought forward under
// page "attendance" as each day's measures, after counting the records, so the page adds up to the design's figures.
//
// The sample contradicts itself in places, and the records follow Maple's rules; docs/design-registry.md lists where.
// Its class table repeats Primary 4 and Primary 5: the repeats are Primary 7 and Senior 2 here.

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"time"

	"github.com/O-Mario88/maple-online-School/api/internal/gate"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

type sampleLabelled struct {
	Label string `json:"label"`
	Value string `json:"value"`
	Delta string `json:"delta"`
}

type attendanceSample struct {
	Stats []struct {
		Value string `json:"value"`
		Label string `json:"label"`
		Sub   string `json:"sub"`
	} `json:"stats"`
	Overview struct {
		Present int64 `json:"present"`
		Late    int64 `json:"late"`
		Absent  int64 `json:"absent"`
		Total   int64 `json:"total"`
	} `json:"overview"`
	Trend struct {
		Students []float64 `json:"students"`
		Teachers []float64 `json:"teachers"`
	} `json:"trend"`
	Punctuality []struct {
		Who   string  `json:"who"`
		Pct   float64 `json:"pct"`
		Delta string  `json:"delta"`
	} `json:"punctuality"`
	ByClass []struct {
		Grade    string `json:"grade"`
		Enrolled int64  `json:"enrolled"`
		Present  int64  `json:"present"`
		Late     int64  `json:"late"`
		Absent   int64  `json:"absent"`
	} `json:"byClass"`
	Teachers []struct {
		Status string `json:"status"`
		Count  int64  `json:"count"`
	} `json:"teachers"`
	Gate []sampleLabelled `json:"gate"`
	Live []struct {
		Name   string   `json:"name"`
		Detail string   `json:"detail"`
		Time   string   `json:"time"`
		Status string   `json:"status"`
		Avatar assetRef `json:"avatar"`
	} `json:"live"`
	Alerts []struct {
		Title string `json:"title"`
		Body  string `json:"body"`
		When  string `json:"when"`
	} `json:"alerts"`
	Insights []sampleLabelled `json:"insights"`
	Comms    []struct {
		Title string `json:"title"`
		Body  string `json:"body"`
	} `json:"comms"`
}

const (
	// historyBase is how many learners (and, a tenth of it, teachers) the sample's earlier days count, so their rates
	// come out to the tenth of a percent the design shows.
	historyBase = 10000
	rateBase    = 10000
	trendPoints = 5
)

// gradeRenames are the class table's repeated rows (by position), as the school's other grades.
var gradeRenames = map[int]string{3: "Primary 7", 4: "Senior 2"}

var firstNumber = regexp.MustCompile(`[-+]?[0-9][0-9,]*(\.[0-9]+)?`)

// sampleNumber is the first number in a sample string: "1,248" is 1248 and "↑ +1.4% vs last week" is 1.4.
func sampleNumber(s string) (float64, error) {
	m := firstNumber.FindString(s)
	if m == "" {
		return 0, fmt.Errorf("no number in %q", s)
	}
	return strconv.ParseFloat(strings.ReplaceAll(m, ",", ""), 64)
}

// ratePair is the count out of den whose rate, to a tenth of a percent, is pct.
func ratePair(pct float64, den int64) (int64, error) {
	pct = math.Round(pct*10) / 10
	num := int64(math.Round(pct / 100 * float64(den)))
	if den <= 0 || math.Round(1000*float64(num)/float64(den))/10 != pct {
		return 0, fmt.Errorf("no count of %d makes %.1f%%", den, pct)
	}
	return num, nil
}

func labelledNumber(rows []sampleLabelled, label string) (value, delta float64, err error) {
	for _, r := range rows {
		if r.Label != label {
			continue
		}
		if value, err = sampleNumber(r.Value); err != nil || r.Delta == "" {
			return value, 0, err
		}
		delta, err = sampleNumber(r.Delta)
		return value, delta, err
	}
	return 0, 0, fmt.Errorf("the sample has no %q", label)
}

// attendanceTargets are the design's figures by day (0 is the seeded day, 1 a week before it, and so on to 4) and
// measure.
func attendanceTargets(x attendanceSample) ([]map[string]int64, error) {
	if len(x.Stats) < 6 || len(x.Trend.Students) != trendPoints || len(x.Trend.Teachers) != trendPoints || len(x.Punctuality) != 2 {
		return nil, errors.New("the export's Attendance sample is not the design's")
	}
	days := make([]map[string]int64, trendPoints)
	for i := range days {
		days[i] = map[string]int64{}
	}
	if err := attendanceToday(x, days[0]); err != nil {
		return nil, err
	}
	if err := attendanceRates(x, days[0], days[1]); err != nil {
		return nil, err
	}
	// The four earlier weeks of the trend; the seeded day's own point is its figures.
	for i := 1; i < trendPoints; i++ {
		d, point := days[i], trendPoints-1-i
		d["students_total"], d["teachers_total"] = historyBase, historyBase/10
		var err error
		if d["students_present"], err = ratePair(x.Trend.Students[point], historyBase); err != nil {
			return nil, err
		}
		if d["teachers_on_time"], err = ratePair(x.Trend.Teachers[point], historyBase/10); err != nil {
			return nil, err
		}
	}
	return days, nil
}

// attendanceToday sets the seeded day's counts: learners, teachers, check-ins, the gate, grades and notices.
func attendanceToday(x attendanceSample, today map[string]int64) error {
	teachers, err := sampleNumber(x.Stats[1].Value)
	if err != nil {
		return err
	}
	checkIns, err := sampleNumber(x.Stats[4].Value)
	if err != nil {
		return err
	}
	today["students_total"], today["students_present"] = x.Overview.Total, x.Overview.Present
	today["students_late"], today["students_absent"] = x.Overview.Late, x.Overview.Absent
	today["teachers_total"], today["check_ins"] = int64(teachers), int64(checkIns)
	for _, t := range x.Teachers {
		key := map[string]string{"Present (On Time)": "teachers_on_time", "Present (Late)": "teachers_late", "On Leave": "teachers_leave"}[t.Status]
		if key != "" {
			today[key] = t.Count
		}
	}
	for key, label := range map[string]string{"gate_in": "Gate Entries (In)", "gate_out": "Gate Exits (Out)", "on_campus": "On Campus Now",
		"bus_in": "Bus Arrivals", "bus_out": "Bus Departures"} {
		v, _, err := labelledNumber(x.Gate, label)
		if err != nil {
			return err
		}
		today[key] = int64(v)
	}
	for i, g := range x.ByClass {
		label := g.Grade
		if renamed, ok := gradeRenames[i]; ok {
			label = renamed
		}
		today["grade:"+label+":enrolled"], today["grade:"+label+":present"] = g.Enrolled, g.Present
		today["grade:"+label+":late"], today["grade:"+label+":absent"] = g.Late, g.Absent
	}
	for _, c := range x.Comms {
		key := map[string]string{"Parent Notifications": "parent_notices", "Teacher Reminders": "teacher_notices"}[c.Title]
		if key == "" {
			continue
		}
		n, err := sampleNumber(c.Body)
		if err != nil {
			return err
		}
		today[key] = int64(n)
	}
	return nil
}

// attendanceRates sets the counts behind the seeded day's rates and the week before's: gate check-ins of the
// learners present, punctuality, lesson attendance, the commute and clocking out, and discipline incidents.
func attendanceRates(x attendanceSample, today, week map[string]int64) error {
	gateNow, err := sampleNumber(x.Stats[5].Value)
	if err != nil {
		return err
	}
	gateChange, err := sampleNumber(x.Stats[5].Sub)
	if err != nil {
		return err
	}
	weekPresent, err := ratePair(x.Trend.Students[trendPoints-2], historyBase)
	if err != nil {
		return err
	}
	type rate struct {
		num, den    string
		now, change float64
		base        int64 // 0: the den already set (learners present, learners in)
	}
	rates := []rate{{num: "students_in", den: "students_present", now: gateNow, change: gateChange}}
	for i, p := range [][2]string{{"students_on_time", "students_in"}, {"teacher_lessons_on_time", "teacher_lessons"}} {
		change, err := sampleNumber(x.Punctuality[i].Delta)
		if err != nil {
			return err
		}
		base := int64(0)
		if p[1] == "teacher_lessons" {
			base = rateBase
		}
		rates = append(rates, rate{num: p[0], den: p[1], now: x.Punctuality[i].Pct, change: change, base: base})
	}
	for _, i := range []struct {
		label, num, den string
		base            int64
	}{{"Lesson Attendance", "lesson_ok", "lesson_checks", rateBase}, {"Daily Commute", "commute_on_time", "commute_riders", rateBase},
		{"Clocked Out (Evening)", "students_out", "students_in", 0}} {
		now, change, err := labelledNumber(x.Insights, i.label)
		if err != nil {
			return err
		}
		rates = append(rates, rate{num: i.num, den: i.den, now: now, change: change, base: i.base})
	}
	week["students_present"] = weekPresent
	for _, r := range rates {
		for d, pct := range map[*map[string]int64]float64{&today: r.now, &week: r.now - r.change} {
			if r.base > 0 {
				(*d)[r.den] = r.base
			}
			n, err := ratePair(pct, (*d)[r.den])
			if err != nil {
				return fmt.Errorf("%s: %w", r.num, err)
			}
			(*d)[r.num] = n
		}
	}
	// "0 Incidents, ↓ -100%": none on the day, some a week before.
	if _, change, err := labelledNumber(x.Insights, "Discipline & Conduct"); err != nil {
		return err
	} else if change < 0 {
		week["incidents"] = 1
	}
	return nil
}

// seedAttendancePage stores the Attendance sample for the day the database is seeded.
func seedAttendancePage(ctx context.Context, s *seeder, pages pagesExport, appRoot string, now time.Time) (int, error) {
	var admin struct {
		Attendance attendanceSample `json:"attendance"`
	}
	if err := json.Unmarshal(pages.Pages["schoolAdmin"], &admin); err != nil {
		return 0, fmt.Errorf("attendance: %w", err)
	}
	x := admin.Attendance
	targets, err := attendanceTargets(x)
	if err != nil {
		return 0, err
	}
	zone, err := time.LoadLocation("Africa/Kampala")
	if err != nil {
		return 0, err
	}
	local := now.In(zone)
	today := time.Date(local.Year(), local.Month(), local.Day(), 0, 0, 0, 0, time.UTC)
	school, err := s.scalar(`SELECT id FROM institutions_institution WHERE name = $1 ORDER BY id LIMIT 1`, rosterSchool)
	if err != nil {
		return 0, fmt.Errorf("find %s: %w", rosterSchool, err)
	}
	if err := storeAttendanceRecords(ctx, s, x, school, today, zone, appRoot); err != nil {
		return 0, err
	}
	// The QR Scanner judges scans against the school's day: learners and staff due at 7:30, dismissal at 4:30 and five
	// minutes' grace for a lesson, as the sample's scans read.
	if err := s.exec(`INSERT INTO school_gate_hours (school_id, students_due, staff_due, dismissal, grace_minutes)
		VALUES ($1, '07:30', '07:30', '16:30', 5) ON CONFLICT (school_id) DO NOTHING`, school); err != nil {
		return 0, fmt.Errorf("the school's gate hours: %w", err)
	}
	q := dbgen.New(s.pool)
	stored := 0
	for i, want := range targets {
		day := today.AddDate(0, 0, -7*i)
		held, err := gate.DayRecords(ctx, q, school, day)
		if err != nil {
			return 0, err
		}
		term, err := s.scalar(`SELECT id FROM scheduling_academicterm WHERE institution_id = $1 AND start_date <= $2::date
			ORDER BY (end_date >= $2::date) DESC, start_date DESC LIMIT 1`, school, day)
		if err != nil {
			return 0, fmt.Errorf("the term of %s: %w", day.Format(time.DateOnly), err)
		}
		for key, n := range want {
			rest := n - held[key]
			if rest < 0 {
				return 0, fmt.Errorf("%s: the records already count %d %s, more than the design's %d", day.Format(time.DateOnly), held[key], key, n)
			}
			if rest == 0 {
				continue
			}
			if err := s.exec(`INSERT INTO school_brought_forward (school_id, page, measure, term_id, amount) VALUES ($1, $2, $3, $4, $5)`,
				school, gate.Page, gate.Measure(day, key), term, rest); err != nil {
				return 0, fmt.Errorf("bring forward %s: %w", key, err)
			}
			stored++
		}
	}
	return stored, nil
}

// clockOn is a sample clock time ("7:18 AM") on day, in the school's zone.
func clockOn(day time.Time, clock string, zone *time.Location) (time.Time, error) {
	t, err := time.Parse("3:04 PM", clock)
	if err != nil {
		return time.Time{}, err
	}
	return time.Date(day.Year(), day.Month(), day.Day(), t.Hour(), t.Minute(), 0, 0, zone), nil
}

// staff makes a sample teacher a member of the school's staff, once.
func (s *seeder) staff(name, role string, school int64) (int64, error) {
	id, err := s.person(name, "teacher", "")
	if err != nil {
		return 0, err
	}
	return id, s.exec(`INSERT INTO institutions_institutionmembership (role, status, joined_at, institution_id, user_id)
		SELECT $1, 'active', now(), $2, $3 WHERE NOT EXISTS (
		  SELECT 1 FROM institutions_institutionmembership WHERE institution_id = $2 AND user_id = $3)`, role, school, id)
}

// storeAttendanceStaff adds the teachers the sample names: Mr. James Otim with a Mathematics class, the two on
// approved leave for the day, and Mr. Henry Ochan.
func storeAttendanceStaff(s *seeder, school, head int64, day time.Time) (int64, error) {
	otim, err := s.staff("Mr. James Otim", "subject_teacher", school)
	if err != nil {
		return 0, err
	}
	if err := s.exec(`INSERT INTO classes_class (title, visibility, is_published, created_at, class_level_id, institution_id, teacher_id, institution_subject_id)
		SELECT 'Senior 1 Mathematics', 'private', true, now(), l.id, $1, $2, c.institution_subject_id
		FROM curriculum_classlevel l, classes_class c
		WHERE l.name = 'S1' AND c.institution_id = $1 AND c.title = 'Mathematics' AND c.institution_subject_id IS NOT NULL
		LIMIT 1`, school, otim); err != nil {
		return 0, fmt.Errorf("mr. James Otim's class: %w", err)
	}
	for _, name := range []string{"Mrs. Nambooze", "Mr. Lwanyaga", "Mr. Henry Ochan"} {
		id, err := s.staff(name, "class_teacher", school)
		if err != nil {
			return 0, err
		}
		if name == "Mr. Henry Ochan" {
			continue
		}
		if err := s.exec(`INSERT INTO school_staff_leave (school_id, teacher_id, starts_on, ends_on, reason, approved_by)
			VALUES ($1, $2, $3::date, $3::date, 'Approved leave', $4)`, school, id, day, head); err != nil {
			return 0, fmt.Errorf("leave for %s: %w", name, err)
		}
	}
	return otim, nil
}

func storeAttendanceRecords(ctx context.Context, s *seeder, x attendanceSample, school int64, day time.Time, zone *time.Location, appRoot string) error {
	if len(x.Live) != 3 || len(x.Alerts) != 4 {
		return errors.New("the export's Attendance sample is not the design's")
	}
	head, err := s.scalar(`SELECT user_id FROM institutions_institutionmembership WHERE institution_id = $1 AND role = 'headteacher' ORDER BY id LIMIT 1`, school)
	if err != nil {
		return fmt.Errorf("the headteacher: %w", err)
	}
	otim, err := storeAttendanceStaff(s, school, head, day)
	if err != nil {
		return err
	}
	blobs := mediaBlobs()
	for i, p := range x.Live {
		role, mode, result, id := "student", "entry", "ok", otim
		if strings.HasSuffix(p.Detail, "Teacher") {
			role = "teacher"
		}
		switch p.Status {
		case "Late":
			result = "late"
		case "Out":
			mode = "exit"
		}
		if role == "student" {
			if id, err = s.user(p.Name); err != nil {
				return err
			}
			// The learner's home class is the one the design names, when they are in it: their latest class.
			class := strings.TrimSpace(strings.Split(p.Detail, "•")[0])
			if err := s.exec(`UPDATE classes_classenrollment e SET enrolled_at = now() FROM classes_class c
				WHERE c.id = e.enrolled_class_id AND c.institution_id = $1 AND c.title = $2 AND e.student_id = $3`, school, class, id); err != nil {
				return err
			}
		}
		when, err := clockOn(day, p.Time, zone)
		if err != nil {
			return err
		}
		if err := s.exec(`INSERT INTO school_gate_scans (school_id, person_id, person_role, mode, result, scanned_at, scanned_by, client_key)
			VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`, school, id, role, mode, result, when, head, fmt.Sprintf("design-%s-%d", day.Format("20060102"), i)); err != nil {
			return fmt.Errorf("%s's scan: %w", p.Name, err)
		}
		var has bool
		if err := s.pool.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM profile_photos WHERE user_id = $1)`, id).Scan(&has); err != nil {
			return err
		}
		if !has && p.Avatar.Path != "" {
			if err := s.sharedProfilePhoto(blobs, id, filepath.Join(appRoot, p.Avatar.Path)); err != nil {
				return fmt.Errorf("%s's face: %w", p.Name, err)
			}
		}
	}
	return storeAttendanceNotices(s, x, school, day, zone)
}

// storeAttendanceNotices stores the day's alerts (to the office, a parent and teachers) and its announcement.
func storeAttendanceNotices(s *seeder, x attendanceSample, school int64, day time.Time, zone *time.Location) error {
	kinds := []struct{ audience, kind string }{{"office", "late"}, {"parent", "late"}, {"teacher", "lesson"}, {"teacher", "leave"}}
	for i, a := range x.Alerts {
		when, err := clockOn(day, a.When, zone)
		if err != nil {
			return err
		}
		if err := s.exec(`INSERT INTO school_attendance_notices (school_id, audience, kind, title, body, sent_at) VALUES ($1, $2, $3, $4, $5, $6)`,
			school, kinds[i].audience, kinds[i].kind, a.Title, a.Body, when); err != nil {
			return fmt.Errorf("alert %q: %w", a.Title, err)
		}
	}
	for _, c := range x.Comms {
		if c.Title != "Announcements" {
			continue
		}
		when, err := clockOn(day, "10:00 AM", zone)
		if err != nil {
			return err
		}
		return s.exec(`INSERT INTO school_attendance_notices (school_id, audience, kind, title, sent_at) VALUES ($1, 'school', 'update', $2, $3)`,
			school, strings.TrimSuffix(c.Body, " sent"), when)
	}
	return errors.New("the sample has no announcement")
}
