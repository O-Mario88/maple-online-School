package main

import (
	"encoding/json"
	"testing"
)

// attendanceSampleJSON is the design's Attendance sample, as the export writes it (the parts the seed reads).
const attendanceSampleJSON = `{
  "stats": [{"value": "1,248", "label": "Students", "sub": "Present: 1,181 (94.6%)"}, {"value": "87", "label": "Teachers", "sub": ""},
    {"value": "28", "label": "Late Arrivals", "sub": ""}, {"value": "5", "label": "Absent", "sub": ""},
    {"value": "1,258", "label": "Total Check-ins", "sub": ""}, {"value": "99.2%", "label": "Gate Check-in Rate", "sub": "↑ +1.4% vs last week"}],
  "overview": {"present": 1181, "late": 23, "absent": 5, "total": 1248},
  "trend": {"students": [94.4, 94.9, 95.2, 94.6, 95.1], "teachers": [97.5, 97.8, 98, 97.6, 97.7]},
  "punctuality": [{"who": "Students", "pct": 95.8, "delta": "↑ +2.1%"}, {"who": "Teachers", "pct": 98.3, "delta": "↑ +0.8%"}],
  "byClass": [{"grade": "Primary 4", "enrolled": 162, "present": 156, "late": 4, "absent": 2}, {"grade": "Primary 5", "enrolled": 148, "present": 140, "late": 6, "absent": 2},
    {"grade": "Primary 6", "enrolled": 155, "present": 147, "late": 5, "absent": 3}, {"grade": "Primary 4", "enrolled": 142, "present": 137, "late": 3, "absent": 2},
    {"grade": "Primary 5", "enrolled": 138, "present": 129, "late": 6, "absent": 3}, {"grade": "Senior 1", "enrolled": 220, "present": 208, "late": 7, "absent": 5}],
  "teachers": [{"status": "Present (On Time)", "count": 80}, {"status": "Present (Late)", "count": 5}, {"status": "Absent", "count": 0}, {"status": "On Leave", "count": 2}],
  "gate": [{"label": "Gate Entries (In)", "value": "1,258"}, {"label": "Gate Exits (Out)", "value": "1,246"}, {"label": "On Campus Now", "value": "1,201"},
    {"label": "Bus Arrivals", "value": "12"}, {"label": "Bus Departures", "value": "12"}],
  "insights": [{"label": "Lesson Attendance", "value": "98.1%", "delta": "↑ +1.3%"}, {"label": "Daily Commute", "value": "97.7%", "delta": "↑ +0.9%"},
    {"label": "Clocked Out (Evening)", "value": "98.9%", "delta": "↑ +1.1%"}, {"label": "Leave & Absence", "value": "2 (On Leave)", "delta": "5 (Absent)"},
    {"label": "Discipline & Conduct", "value": "0 Incidents", "delta": "↓ -100%"}, {"label": "Health & Wellness", "value": "0 Reports", "delta": "On Track"}],
  "comms": [{"title": "Parent Notifications", "body": "28 sent today"}, {"title": "Teacher Reminders", "body": "5 sent"}, {"title": "Announcements", "body": "Attendance update sent"}]
}`

func rateOf(num, den int64) float64 { return float64(int64(1000*float64(num)/float64(den)+0.5)) / 10 }

func TestTheAttendanceSampleComesOutAsTheDesignShowsIt(t *testing.T) {
	var x attendanceSample
	if err := json.Unmarshal([]byte(attendanceSampleJSON), &x); err != nil {
		t.Fatal(err)
	}
	days, err := attendanceTargets(x)
	if err != nil {
		t.Fatal(err)
	}
	today, week := days[0], days[1]
	if today["students_total"] != 1248 || today["teachers_total"] != 87 || today["check_ins"] != 1258 || today["gate_out"] != 1246 ||
		today["teachers_leave"] != 2 || today["parent_notices"] != 28 || today["bus_out"] != 12 {
		t.Fatalf("the day's counts: %v", today)
	}
	if today["grade:Primary 7:enrolled"] != 142 || today["grade:Senior 2:present"] != 129 || today["grade:Primary 4:enrolled"] != 162 {
		t.Errorf("the repeated grades are Primary 7 and Senior 2: %v", today)
	}
	for _, r := range []struct {
		name            string
		num, den        string
		now, weekBefore float64
	}{
		{"gate rate", "students_in", "students_present", 99.2, 97.8},
		{"learners on time", "students_on_time", "students_in", 95.8, 93.7},
		{"lessons started on time", "teacher_lessons_on_time", "teacher_lessons", 98.3, 97.5},
		{"lesson attendance", "lesson_ok", "lesson_checks", 98.1, 96.8},
		{"commute", "commute_on_time", "commute_riders", 97.7, 96.8},
		{"clocked out", "students_out", "students_in", 98.9, 97.8},
	} {
		if got := rateOf(today[r.num], today[r.den]); got != r.now {
			t.Errorf("%s: %v, want %v", r.name, got, r.now)
		}
		if got := rateOf(week[r.num], week[r.den]); got != r.weekBefore {
			t.Errorf("%s a week before: %v, want %v", r.name, got, r.weekBefore)
		}
	}
	if week["incidents"] == 0 || today["incidents"] != 0 {
		t.Errorf("no incidents on the day, some a week before (↓ -100%%): %v %v", today["incidents"], week["incidents"])
	}
	for i, want := range []float64{94.6, 95.2, 94.9, 94.4} {
		d := days[i+1]
		if got := rateOf(d["students_present"], d["students_total"]); got != want {
			t.Errorf("trend %d weeks back: %v, want %v", i+1, got, want)
		}
	}
	if got := rateOf(days[4]["teachers_on_time"], days[4]["teachers_total"]); got != 97.5 {
		t.Errorf("teachers four weeks back: %v", got)
	}
}
