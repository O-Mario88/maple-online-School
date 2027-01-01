package gate

import (
	"context"
	"fmt"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// Page is the page name of the figures Attendance brings forward. Each is a day's measure, "day:2026-12-10:students_present".
const Page = "attendance"

// TeachingStaff are the school roles counted as its teachers.
var TeachingStaff = []string{"headteacher", "deputy", "dos", "class_teacher", "subject_teacher"}

// Measure names a day's figure as it is brought forward.
func Measure(day time.Time, key string) string { return "day:" + day.Format(time.DateOnly) + ":" + key }

func pgDay(day time.Time) pgtype.Date { return pgtype.Date{Time: day, Valid: true} }

// DayRecords counts what the school's records hold for a day, by the keys the page adds brought-forward figures to.
func DayRecords(ctx context.Context, q *dbgen.Queries, school int64, day time.Time) (map[string]int64, error) {
	d := pgDay(day)
	people, err := q.AttendancePeople(ctx, dbgen.AttendancePeopleParams{SchoolID: school, TeacherRoles: TeachingStaff})
	if err != nil {
		return nil, fmt.Errorf("people: %w", err)
	}
	reg, err := q.AttendanceRegisterDay(ctx, dbgen.AttendanceRegisterDayParams{SchoolID: school, Day: d})
	if err != nil {
		return nil, fmt.Errorf("registers: %w", err)
	}
	scans, err := q.AttendanceScanDay(ctx, dbgen.AttendanceScanDayParams{SchoolID: school, Day: d})
	if err != nil {
		return nil, fmt.Errorf("scans: %w", err)
	}
	leave, err := q.AttendanceLeaveDay(ctx, dbgen.AttendanceLeaveDayParams{SchoolID: school, Day: d})
	if err != nil {
		return nil, fmt.Errorf("leave: %w", err)
	}
	notices, err := q.AttendanceNoticeCounts(ctx, dbgen.AttendanceNoticeCountsParams{SchoolID: school, Day: d})
	if err != nil {
		return nil, fmt.Errorf("notices: %w", err)
	}
	grades, err := q.AttendanceGrades(ctx, dbgen.AttendanceGradesParams{SchoolID: school, Day: d})
	if err != nil {
		return nil, fmt.Errorf("grades: %w", err)
	}
	out := map[string]int64{
		"students_total": people.Students, "students_present": reg.Present, "students_late": reg.Late, "students_absent": reg.Absent,
		"teachers_total": people.Teachers, "teachers_on_time": scans.TeachersOnTime, "teachers_late": scans.TeachersLate,
		"teachers_leave": leave,
		"gate_in":        scans.GateIn, "gate_out": scans.GateOut, "on_campus": scans.OnCampus, "check_ins": scans.CheckIns,
		"students_in": scans.StudentsIn, "students_on_time": scans.StudentsOnTime, "students_out": scans.StudentsOut,
		"lesson_checks": scans.LessonChecks, "lesson_ok": scans.LessonOk,
		"teacher_lessons": scans.TeacherLessons, "teacher_lessons_on_time": scans.TeacherLessonsOnTime,
		"parent_notices": notices.Parents, "teacher_notices": notices.Teachers,
	}
	for _, g := range grades {
		label := GradeLabel(g.Grade)
		out["grade:"+label+":enrolled"] = g.Enrolled
		out["grade:"+label+":present"] = g.Present
		out["grade:"+label+":late"] = g.Late
		out["grade:"+label+":absent"] = g.Absent
	}
	return out, nil
}

// GradeLabel writes a class level as the page does: "P4" is "Primary 4" and "S1" is "Senior 1".
func GradeLabel(level string) string {
	if len(level) >= 2 {
		if _, err := strconv.Atoi(level[1:]); err == nil {
			switch level[0] {
			case 'P':
				return "Primary " + level[1:]
			case 'S':
				return "Senior " + level[1:]
			}
		}
	}
	return level
}

// gradeRank orders grades: the primary years, then the senior years, then any other.
func gradeRank(label string) int {
	for prefix, base := range map[string]int{"Primary ": 0, "Senior ": 7} {
		if n, err := strconv.Atoi(strings.TrimPrefix(label, prefix)); err == nil && strings.HasPrefix(label, prefix) {
			return base + n
		}
	}
	return 100
}

// registersTaken is whether any learner was marked on the day; teachersSeen whether any teacher came in. Without them
// the day has no attendance to speak of, which is not the same as none.
func (f figures) registersTaken() bool {
	return f.of("students_present")+f.of("students_late")+f.of("students_absent") > 0
}

func (f figures) teachersSeen() bool { return f.of("teachers_on_time")+f.of("teachers_late") > 0 }
