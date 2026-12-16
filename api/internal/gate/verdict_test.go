package gate

import (
	"testing"
	"time"
)

func at(h, m int) time.Time {
	return time.Date(2026, 12, 8, h, m, 0, 0, time.FixedZone("EAT", 3*60*60))
}

func TestTheScannerJudgesEachScanAsTheSchoolDayHasIt(t *testing.T) {
	hours := Hours{StudentsDue: 7*60 + 30, StaffDue: 7*60 + 30, Dismissal: 16*60 + 30, Grace: 5}
	lesson := &Lesson{Class: "Primary 5A", Subject: "English", Room: "Room 4", Start: 8*60 + 40}
	cases := []struct {
		name   string
		in     Scan
		result string
		msg    string
		alert  string
	}{
		{"learner in on time", Scan{Role: "student", Mode: "entry", At: at(7, 18)}, "ok", "On time • Parent notified", ""},
		{"learner in late, often", Scan{Role: "student", Mode: "entry", At: at(7, 42), LateThisWeek: 2}, "late", "Late by 12 min • 3rd time this week • Parent alerted", "late"},
		{"learner in late, first time", Scan{Role: "student", Mode: "entry", At: at(7, 31)}, "late", "Late by 1 min • Parent alerted", "late"},
		{"revoked badge", Scan{Role: "student", Mode: "entry", At: at(7, 0), Revoked: ptr(at(6, 0).AddDate(0, 0, -6))}, "denied", "Badge revoked on Dec 2 • Send to the front office", "denied"},
		{"replaced badge", Scan{Role: "student", Mode: "entry", At: at(7, 0), Replaced: true}, "denied", "This badge was replaced • Use the newest badge", "denied"},
		{"not on the roll", Scan{Role: "", Mode: "entry", At: at(7, 0)}, "denied", "Not on this school's roll • Send to the front office", ""},
		{"teacher in on time", Scan{Role: "teacher", Mode: "entry", At: at(7, 16)}, "ok", "Reported 7:16 AM • Due 7:30 AM", ""},
		{"teacher in late", Scan{Role: "teacher", Mode: "entry", At: at(7, 45)}, "late", "Reported 7:45 AM • Due 7:30 AM • 15 min late", ""},
		{"learner leaves early", Scan{Role: "student", Mode: "exit", At: at(14, 0)}, "late", "Leaving before 4:30 PM • No early-departure note • Parent alerted", "early_exit"},
		{"learner leaves after school", Scan{Role: "student", Mode: "exit", At: at(16, 35)}, "ok", "Checked out • Parent notified", ""},
		{"teacher leaves", Scan{Role: "teacher", Mode: "exit", At: at(17, 2)}, "ok", "Checked out at 5:02 PM", ""},
		{"teacher starts on time", Scan{Role: "teacher", Mode: "lesson", At: at(8, 43), Lesson: lesson}, "ok", "Lesson started on time • Primary 5A English, Room 4", ""},
		{"teacher starts late", Scan{Role: "teacher", Mode: "lesson", At: at(8, 46), Lesson: lesson}, "late", "Primary 5A English started 8:46 AM (6 min late)", "lesson"},
		{"learner in the lesson", Scan{Role: "student", Mode: "lesson", At: at(8, 41), Lesson: lesson}, "ok", "Marked present in Primary 5A English", ""},
		{"learner late to the lesson", Scan{Role: "student", Mode: "lesson", At: at(8, 52), Lesson: lesson}, "late", "Late to Primary 5A English by 12 min", ""},
		{"no lesson now", Scan{Role: "teacher", Mode: "lesson", At: at(12, 0)}, "denied", "No lesson on the timetable now", ""},
		{"manual check-in", Scan{Role: "student", Mode: "entry", At: at(7, 10), Manual: true}, "ok", "Manual check-in • On time • Parent notified", ""},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			v := Judge(c.in, hours)
			if v.Result != c.result || v.Message != c.msg || v.Alert != c.alert {
				t.Errorf("got %q %q %q, want %q %q %q", v.Result, v.Message, v.Alert, c.result, c.msg, c.alert)
			}
		})
	}
}

func ptr[T any](v T) *T { return &v }
