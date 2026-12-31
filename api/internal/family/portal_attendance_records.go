package family

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/inbox"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// The parent's Attendance page is the child's own registers for this week: the school's gate and daily register, and the
// register of each live class (audit finding F-53). A day nobody recorded is left out, never called an absence.

const (
	maxExcuseNote = 300

	dayPresent = "present"
	dayLate    = "late"
	dayAbsent  = "absent"
	dayExcused = "excused"
)

// excuseReasons are the reasons the page offers.
var excuseReasons = []string{"Sick", "Offline", "Family"}

var (
	errExcuse = errors.New("Maple can't send this")
	// errNobodyToTell is a child in no class, whose absence no teacher would hear about.
	errNobodyToTell = errors.New("your child isn't in a class with a teacher on Maple yet, so there is nobody to tell")
)

// attendanceDay is what the records say about one day.
type attendanceDay struct {
	day        time.Time
	register   string // the day's register, or "" when none was taken
	arrived    *time.Time
	arrivedOK  string // the gate's own verdict: ok or late
	live       int    // live classes with a register for the child
	joined     int
	joinedLate int
	excusedOff int // live classes the teacher excused them from
	reason     string
	note       string
	byMe       bool
}

func liveClasses(n int) string {
	if n == 1 {
		return "1 live class"
	}
	return fmt.Sprintf("%d live classes", n)
}

// reads is the day's status and the line that explains it. The gate or the day's register speaks first, then the live
// classes; an absence a parent explained is an excused one.
func (d attendanceDay) reads() (status, detail string) {
	missed := d.live - d.joined - d.excusedOff
	switch {
	case d.arrived != nil:
		status, detail = dayPresent, "Arrived "+d.arrived.In(kampala).Format("15:04")
		if d.arrivedOK == dayLate || d.register == dayLate {
			status = dayLate
		}
	case d.register == dayPresent:
		status, detail = dayPresent, "Marked present"
	case d.register == dayLate:
		status, detail = dayLate, "Marked late"
	case d.register == dayAbsent || d.joined == 0:
		return d.away()
	default:
		status, detail = dayPresent, fmt.Sprintf("Joined %d of %s", d.joined, liveClasses(d.live))
		if d.joinedLate > 0 {
			status = dayLate
		}
		return status, detail + d.ownNote()
	}
	if missed > 0 {
		detail += " · missed " + liveClasses(missed)
	}
	return status, detail + d.ownNote()
}

// away is a day the child wasn't seen.
func (d attendanceDay) away() (status, detail string) {
	switch {
	case d.reason != "" && d.byMe:
		return dayExcused, d.reason + " · excused by you"
	case d.reason != "":
		return dayExcused, d.reason + " · excused by another guardian"
	case d.register == dayAbsent:
		return dayAbsent, "Marked absent"
	case d.excusedOff > 0 && d.excusedOff == d.live:
		return dayExcused, "Excused by the teacher"
	}
	return dayAbsent, "Missed " + liveClasses(d.live-d.excusedOff)
}

// ownNote is what this parent told the school about the day; another guardian's words stay theirs.
func (d attendanceDay) ownNote() string {
	if d.note == "" || !d.byMe {
		return ""
	}
	return " · " + d.note
}

// weekStart is the Monday of the school's week that now falls in.
func weekStart(now time.Time) time.Time {
	at := now.In(kampala)
	return time.Date(at.Year(), at.Month(), at.Day()-(int(at.Weekday())+6)%7, 0, 0, 0, 0, kampala)
}

// weekOf is the child's week so far, the newest day first.
func (s *PostgresStore) weekOf(ctx context.Context, parent, child int64, now time.Time) ([]AttendanceFeedDay, error) {
	from := weekStart(now).Format(time.DateOnly)
	rows, err := s.pool.Query(ctx, `
		WITH days AS (SELECT ($3::date + n) AS day FROM generate_series(0, 6) n),
		gate AS (
		  SELECT DISTINCT ON (day) (g.scanned_at AT TIME ZONE 'Africa/Kampala')::date AS day, g.scanned_at, g.result
		    FROM school_gate_scans g
		   WHERE g.person_id = $2 AND g.mode = 'entry' AND g.result <> 'denied'
		     AND g.scanned_at >= $3::date::timestamp AT TIME ZONE 'Africa/Kampala'
		   ORDER BY day, g.scanned_at),
		live AS (
		  SELECT (x.held AT TIME ZONE 'Africa/Kampala')::date AS day, count(*) AS n,
		         count(*) FILTER (WHERE x.status IN ('present', 'late')) AS joined,
		         count(*) FILTER (WHERE x.status = 'late') AS late, count(*) FILTER (WHERE x.status = 'excused') AS excused
		    FROM (SELECT DISTINCT ON (a.lesson_id) a.status,
		                 COALESCE((SELECT min(l.scheduled_start) FROM live_sessions_livesession l WHERE l.lesson_id = a.lesson_id), a.recorded_at) AS held
		            FROM lessons_lessonattendance a WHERE a.student_id = $2 ORDER BY a.lesson_id, a.id DESC) x
		   GROUP BY 1),
		excuse AS (
		  SELECT DISTINCT ON (excuse_date) excuse_date AS day, reason, note, parent_user_id = $1 AS mine
		    FROM family_absence_excuses WHERE child_user_id = $2 ORDER BY excuse_date, parent_user_id = $1 DESC, id DESC)
		SELECT d.day::date, COALESCE(r.status, ''), gate.scanned_at, COALESCE(gate.result, ''), COALESCE(live.n, 0)::int, COALESCE(live.joined, 0)::int,
		       COALESCE(live.late, 0)::int, COALESCE(live.excused, 0)::int, COALESCE(e.reason, ''), COALESCE(e.note, ''), COALESCE(e.mine, false)
		  FROM days d
		  LEFT JOIN attendance_dailyregister r ON r.student_id = $2 AND r.record_date = d.day
		  LEFT JOIN gate ON gate.day = d.day
		  LEFT JOIN live ON live.day = d.day
		  LEFT JOIN excuse e ON e.day = d.day
		 WHERE r.id IS NOT NULL OR gate.day IS NOT NULL OR live.day IS NOT NULL OR e.day IS NOT NULL
		 ORDER BY d.day DESC`, parent, child, from)
	if err != nil {
		return nil, fmt.Errorf("load the child's week: %w", err)
	}
	defer rows.Close()
	out := []AttendanceFeedDay{}
	for rows.Next() {
		var d attendanceDay
		if err := rows.Scan(&d.day, &d.register, &d.arrived, &d.arrivedOK, &d.live, &d.joined, &d.joinedLate, &d.excusedOff,
			&d.reason, &d.note, &d.byMe); err != nil {
			return nil, fmt.Errorf("read a day of the child's week: %w", err)
		}
		row := AttendanceFeedDay{ID: int64(d.day.Year()*10000 + int(d.day.Month())*100 + d.day.Day()), ChildUserID: child, Day: d.day.Format("Mon 2 Jan")}
		row.Status, row.Detail = d.reads()
		out = append(out, row)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("read the child's week: %w", err)
	}
	return out, nil
}

// ExcuseAbsence keeps a parent's word that their child can't come today and tells the class teacher. Said again the same
// day, it changes what was said. Whoever takes the register still decides; Maple only stops calling the day unexplained.
func (s *PostgresStore) ExcuseAbsence(ctx context.Context, userID int64, in ExcuseAbsenceInput) (AbsenceExcuseRecord, error) {
	rec := AbsenceExcuseRecord{}
	name, err := s.linkedChildName(ctx, userID, in.ChildUserID)
	if err != nil {
		return rec, err
	}
	reason, note := strings.TrimSpace(in.Reason), strings.TrimSpace(in.Note)
	if reason == "" {
		reason = excuseReasons[0]
	}
	if !slices.Contains(excuseReasons, reason) {
		return rec, fmt.Errorf("%w: choose Sick, Offline or Family", errExcuse)
	}
	if utf8.RuneCountInString(note) > maxExcuseNote {
		return rec, fmt.Errorf("%w: keep the note to %d letters", errExcuse, maxExcuseNote)
	}
	today := time.Now().In(kampala).Format(time.DateOnly)
	err = pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		// One excuse at a time for a child, so pressing twice keeps one.
		if _, err := tx.Exec(ctx, `SELECT 1 FROM accounts_user WHERE id = $1 FOR NO KEY UPDATE`, in.ChildUserID); err != nil {
			return fmt.Errorf("lock the child's excuses: %w", err)
		}
		var id int64
		var wasReason, wasNote string
		err := tx.QueryRow(ctx, `SELECT id, reason, note FROM family_absence_excuses
			WHERE parent_user_id = $1 AND child_user_id = $2 AND excuse_date = $3::date ORDER BY id DESC LIMIT 1`, userID, in.ChildUserID, today).Scan(&id, &wasReason, &wasNote)
		if err != nil && !errors.Is(err, pgx.ErrNoRows) {
			return fmt.Errorf("find today's excuse: %w", err)
		}
		const fields = ` RETURNING id, child_user_id, reason, note, to_char(excuse_date, 'YYYY-MM-DD'), created_at`
		keep, args := `UPDATE family_absence_excuses SET reason = $2, note = $3 WHERE id = $1`, []any{id, reason, note}
		if id == 0 {
			keep = `INSERT INTO family_absence_excuses (parent_user_id, child_user_id, reason, note, excuse_date) VALUES ($1, $2, $3, $4, $5::date)`
			args = []any{userID, in.ChildUserID, reason, note, today}
		}
		if err := tx.QueryRow(ctx, keep+fields, args...).Scan(&rec.ID, &rec.ChildUserID, &rec.Reason, &rec.Note, &rec.ExcuseDate, &rec.CreatedAt); err != nil {
			return fmt.Errorf("keep the excuse: %w", err)
		}
		if id != 0 && wasReason == reason && wasNote == note {
			return nil
		}
		// A live class already counted as missed today, by Maple and not by the teacher, is an excused one.
		if _, err := tx.Exec(ctx, `UPDATE lessons_lessonattendance a SET status = 'excused' WHERE a.student_id = $1 AND a.status = 'absent' AND a.worked_out
			AND EXISTS (SELECT 1 FROM live_sessions_livesession l WHERE l.lesson_id = a.lesson_id
			            AND (l.scheduled_start AT TIME ZONE 'Africa/Kampala')::date = $2::date)`, in.ChildUserID, today); err != nil {
			return fmt.Errorf("excuse today's live classes: %w", err)
		}
		return tellTeachers(ctx, tx, userID, in.ChildUserID, name, reason, note)
	})
	rec.ChildName = name
	return rec, err
}

// tellTeachers tells the child's class teacher at each school, or their subject teachers where no class is their own, and
// puts it among the day's notices on the school's Attendance page.
func tellTeachers(ctx context.Context, tx pgx.Tx, parent, child int64, name, reason, note string) error {
	rows, err := tx.Query(ctx, `
		WITH mine AS (
		  SELECT c.teacher_id, c.institution_id, c.institution_subject_id IS NULL AS home,
		         bool_or(c.institution_subject_id IS NULL) OVER (PARTITION BY c.institution_id) AS has_home
		    FROM classes_classenrollment e JOIN classes_class c ON c.id = e.enrolled_class_id
		   WHERE e.student_id = $1 AND e.status = 'active' AND c.teacher_id IS NOT NULL)
		SELECT DISTINCT teacher_id, institution_id FROM mine WHERE home OR NOT has_home`, child)
	if err != nil {
		return fmt.Errorf("find the child's teachers: %w", err)
	}
	type place struct {
		teacher int64
		school  *int64
	}
	places, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (place, error) {
		var p place
		return p, row.Scan(&p.teacher, &p.school)
	})
	if err != nil {
		return fmt.Errorf("read the child's teachers: %w", err)
	}
	if len(places) == 0 {
		return errNobodyToTell
	}
	said := reason
	if note != "" {
		said += ": " + note
	}
	title := name + " can't come today"
	told, schools := map[int64]bool{}, map[int64]bool{}
	for _, p := range places {
		if p.school != nil {
			schools[*p.school] = true
		}
		if told[p.teacher] {
			continue
		}
		told[p.teacher] = true
		if err := inbox.Notify(ctx, dbgen.New(tx), p.teacher, inbox.Note{Kind: "attendance", Title: title, Body: "From their parent. " + said, Link: "/teach/attendance"}); err != nil {
			return err
		}
	}
	for school := range schools {
		if _, err := tx.Exec(ctx, `INSERT INTO school_attendance_notices (school_id, audience, kind, title, body, person_id, sent_at)
			VALUES ($1, 'teacher', 'absent', left($2, 160), left($3, 300), $4, now())`, school, title, "Excused by a parent. "+said, child); err != nil {
			return fmt.Errorf("add the school's notice: %w", err)
		}
	}
	return nil
}
