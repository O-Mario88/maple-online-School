package gate

import (
	"fmt"
	"strings"
	"time"
)

// Hours are a school's day: when learners and staff are due at the gate, when learners may leave, and how many
// minutes late a lesson may start before it counts as late. Times are minutes after midnight, Kampala time.
type Hours struct {
	StudentsDue int
	StaffDue    int
	Dismissal   int
	Grace       int
}

// Lesson is the timetabled lesson a lesson check belongs to.
type Lesson struct {
	SlotID  int64
	ClassID int64
	Class   string
	Subject string
	Room    string
	Teacher string
	Start   int
}

func (l Lesson) name() string { return strings.TrimSpace(l.Class + " " + l.Subject) }

// Scan is what the scanner knows when it judges a scan. Role is "student" or "teacher", or empty when the person
// isn't on the school's roll.
type Scan struct {
	Role         string
	Mode         string
	At           time.Time
	Lesson       *Lesson
	Revoked      *time.Time
	Replaced     bool
	Manual       bool
	LateThisWeek int64
}

// Verdict is the scan's result, the line the scanner shows, and the notice it raises ("late", "early_exit",
// "lesson", "denied"), if any.
type Verdict struct {
	Result  string
	Message string
	Alert   string
}

func minutesOf(t time.Time) int { return t.Hour()*60 + t.Minute() }

func clockText(minutes int) string {
	return time.Date(2000, 1, 1, minutes/60, minutes%60, 0, 0, time.UTC).Format("3:04 PM")
}

func ordinal(n int64) string {
	suffix := "th"
	if n%100 < 11 || n%100 > 13 {
		switch n % 10 {
		case 1:
			suffix = "st"
		case 2:
			suffix = "nd"
		case 3:
			suffix = "rd"
		}
	}
	return fmt.Sprintf("%d%s", n, suffix)
}

// Judge decides a scan. Refusals come first: a revoked or replaced badge, or someone not on the roll.
func Judge(s Scan, h Hours) Verdict {
	v := judge(s, h)
	if s.Manual && v.Result != "denied" {
		v.Message = "Manual check-in • " + v.Message
	}
	return v
}

func judge(s Scan, h Hours) Verdict {
	switch {
	case s.Revoked != nil:
		return Verdict{"denied", "Badge revoked on " + s.Revoked.Format("Jan 2") + " • Send to the front office", "denied"}
	case s.Replaced:
		return Verdict{"denied", "This badge was replaced • Use the newest badge", "denied"}
	case s.Role != "student" && s.Role != "teacher":
		return Verdict{"denied", "Not on this school's roll • Send to the front office", ""}
	}
	now := minutesOf(s.At)
	switch s.Mode {
	case "entry":
		return entry(s, h, now)
	case "exit":
		return exit(s, h, now)
	default:
		return lesson(s, h, now)
	}
}

func entry(s Scan, h Hours, now int) Verdict {
	if s.Role == "teacher" {
		msg := fmt.Sprintf("Reported %s • Due %s", clockText(now), clockText(h.StaffDue))
		if now > h.StaffDue {
			return Verdict{"late", fmt.Sprintf("%s • %d min late", msg, now-h.StaffDue), ""}
		}
		return Verdict{"ok", msg, ""}
	}
	if now <= h.StudentsDue {
		return Verdict{"ok", "On time • Parent notified", ""}
	}
	msg := fmt.Sprintf("Late by %d min", now-h.StudentsDue)
	if s.LateThisWeek > 0 {
		msg += " • " + ordinal(s.LateThisWeek+1) + " time this week"
	}
	return Verdict{"late", msg + " • Parent alerted", "late"}
}

func exit(s Scan, h Hours, now int) Verdict {
	if s.Role == "teacher" {
		return Verdict{"ok", "Checked out at " + clockText(now), ""}
	}
	if now < h.Dismissal {
		return Verdict{"late", "Leaving before " + clockText(h.Dismissal) + " • No early-departure note • Parent alerted", "early_exit"}
	}
	return Verdict{"ok", "Checked out • Parent notified", ""}
}

func lesson(s Scan, h Hours, now int) Verdict {
	l := s.Lesson
	if l == nil {
		if s.Role == "teacher" {
			return Verdict{"denied", "No lesson on the timetable now", ""}
		}
		return Verdict{"denied", "No lesson for this learner now", ""}
	}
	late := now - l.Start
	if s.Role == "teacher" {
		if late > h.Grace {
			return Verdict{"late", fmt.Sprintf("%s started %s (%d min late)", l.name(), clockText(now), late), "lesson"}
		}
		where := l.name()
		if l.Room != "" {
			where += ", " + l.Room
		}
		return Verdict{"ok", "Lesson started on time • " + where, ""}
	}
	if late > h.Grace {
		return Verdict{"late", fmt.Sprintf("Late to %s by %d min", l.name(), late), ""}
	}
	return Verdict{"ok", "Marked present in " + l.name(), ""}
}
