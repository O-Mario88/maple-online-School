package schoollessons

import (
	"context"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"
)

// The states of a scheduled lesson. A lesson counts as held once its teacher opened it or its register was taken, and is
// complete once its recording is long enough (lessoncompletion); one that ended with none of those is missed.
const (
	stateUpcoming  = "upcoming"
	stateWaiting   = "waiting"  // it has started and its teacher hasn't come
	stateLive      = "live"     // it is running, with its teacher
	stateChecking  = "checking" // it ended and Teams hasn't sent who came yet
	stateHeld      = "held"
	stateCompleted = "completed"
	stateMissed    = "missed"
	stateCancelled = "cancelled"
)

var states = []string{stateUpcoming, stateWaiting, stateLive, stateChecking, stateHeld, stateCompleted, stateMissed, stateCancelled}

const (
	// onTimeWithin is how long after the start someone may join and still be on time, as in the teacher's register.
	onTimeWithin = 5 * time.Minute
	// teamsWait is how long Maple keeps asking Teams who came to a meeting (livesessions).
	teamsWait = 24 * time.Hour
	teams     = "microsoft_teams"
)

// Ref names a class or a person.
type Ref struct {
	ID   int64  `json:"id"`
	Name string `json:"name"`
}

// Lesson is one scheduled live lesson of the school's.
type Lesson struct {
	ID       int64     `json:"id"`
	Title    string    `json:"title"`
	Class    Ref       `json:"class"`
	Teacher  Ref       `json:"teacher"`
	Subject  string    `json:"subject"`
	StartsAt time.Time `json:"starts_at"`
	Minutes  int       `json:"minutes"`
	State    string    `json:"state"`
	// TeacherJoinedAt is when the teacher came in; null when they didn't, or Maple knows only that they did.
	TeacherJoinedAt *time.Time `json:"teacher_joined_at"`
	// LateMinutes is how long after the start a teacher who wasn't on time came in.
	LateMinutes int `json:"late_minutes"`
	// Expected is the class's learners who weren't excused; Attended came, Late of them after the start.
	Expected int `json:"expected"`
	Attended int `json:"attended"`
	Late     int `json:"late"`
	// Register is whether the teacher, or Teams for them, marked anyone.
	Register bool `json:"register"`
	// RecordedSeconds is how long the lesson's recordings run, as Maple measured them; 0 when it has none.
	RecordedSeconds int `json:"recorded_seconds"`
}

func (l Lesson) lateTeacher() bool { return l.LateMinutes > 0 }

// counted is whether the lesson's learners can be counted: someone was marked or came.
func (l Lesson) counted() bool {
	return (l.State == stateHeld || l.State == stateCompleted || l.State == stateLive) && (l.Register || l.Attended > 0)
}

// peopleOf is everyone a lesson expected or saw: the class's learners when it began, and whoever was marked or came.
// The mark is the teacher's when they set one; a learner nobody marked came if they opened the room.
// What Maple worked out from the room after the class is no mark: the register still waits for its teacher.
const peopleOf = `(
	SELECT x.student_id, r.joined_at, a.status IS NOT NULL AND NOT a.worked_out AS marked,
	       CASE
	         WHEN a.status IN ('absent', 'excused') THEN a.status
	         WHEN a.status = 'late' THEN 'late'
	         WHEN a.status IS NULL AND r.joined_at IS NULL THEN 'absent'
	         WHEN r.status IS NULL AND r.joined_at > s.scheduled_start + $1::interval THEN 'late'
	         ELSE 'present'
	       END AS status
	FROM (
	  SELECT e.student_id FROM classes_classenrollment e
	  WHERE e.enrolled_class_id = c.id AND e.status = 'active' AND e.enrolled_at <= s.scheduled_start
	  UNION SELECT m.student_id FROM lessons_lessonattendance m WHERE m.lesson_id = l.id
	  UNION SELECT j.student_id FROM live_class_register j WHERE j.session_id = s.id AND j.joined_at IS NOT NULL
	) x
	LEFT JOIN LATERAL (SELECT m.status, m.worked_out FROM lessons_lessonattendance m
	  WHERE m.lesson_id = l.id AND m.student_id = x.student_id ORDER BY m.id DESC LIMIT 1) a ON true
	LEFT JOIN live_class_register r ON r.session_id = s.id AND r.student_id = x.student_id
)`

const lessonRows = `
	SELECT s.id, COALESCE(NULLIF(l.short_title, ''), l.title), c.id, c.title, u.id, u.full_name,
	       COALESCE(NULLIF(isub.custom_name, ''), cs.name, '')::text, s.scheduled_start, s.duration_minutes,
	       s.status, s.provider, s.attendance_synced_at IS NOT NULL, h.session_id IS NOT NULL, h.joined_at,
	       p.expected, p.attended, p.late, p.marked, s.ended_at,
	       (SELECT COALESCE(sum(f.seconds), 0) FROM (SELECT max(rec.duration) AS seconds FROM lessons_lessonrecording rec
	          WHERE rec.lesson_id = l.id AND rec.measured GROUP BY rec.url) f)::bigint
	FROM live_sessions_livesession s
	JOIN lessons_lesson l ON l.id = s.lesson_id
	JOIN classes_class c ON c.id = l.parent_class_id
	JOIN accounts_user u ON u.id = c.teacher_id
	LEFT JOIN institutions_institutionsubject isub ON isub.id = c.institution_subject_id
	LEFT JOIN curriculum_subject cs ON cs.id = isub.subject_id
	LEFT JOIN live_session_hosts h ON h.session_id = s.id
	LEFT JOIN LATERAL (
	  SELECT count(*) FILTER (WHERE q.status <> 'excused') AS expected,
	         count(*) FILTER (WHERE q.status IN ('present', 'late')) AS attended,
	         count(*) FILTER (WHERE q.status = 'late') AS late,
	         COALESCE(bool_or(q.marked), false) AS marked
	  FROM ` + peopleOf + ` q
	) p ON true
	WHERE c.institution_id = $2 AND s.scheduled_start IS NOT NULL`

// record is what Maple keeps of a lesson, from which its state is worked out.
type record struct {
	status, provider       string
	synced, hosted, marked bool
	starts                 time.Time
	minutes                int
	// ended is when the teacher ended the class; nil when they didn't.
	ended *time.Time
}

func (r record) state(now time.Time) string {
	end := r.starts.Add(time.Duration(r.minutes) * time.Minute)
	if r.ended != nil && r.ended.Before(end) {
		end = *r.ended
	}
	seen := r.hosted || r.marked
	switch {
	case r.status == stateCancelled:
		return stateCancelled
	case r.status == stateCompleted:
		return stateCompleted
	case now.Before(r.starts):
		return stateUpcoming
	case now.Before(end) && seen:
		return stateLive
	case now.Before(end):
		return stateWaiting
	case seen:
		return stateHeld
	case r.provider == teams && !r.synced && now.Before(end.Add(teamsWait)):
		return stateChecking
	}
	return stateMissed
}

// lateBy is the whole minutes after the start a teacher who came too late to be on time joined.
func lateBy(starts time.Time, joined *time.Time) int {
	if joined == nil || !joined.After(starts.Add(onTimeWithin)) {
		return 0
	}
	return int(joined.Sub(starts).Minutes())
}

func scanLesson(now time.Time) func(pgx.CollectableRow) (Lesson, error) {
	return func(row pgx.CollectableRow) (Lesson, error) {
		var l Lesson
		var r record
		err := row.Scan(&l.ID, &l.Title, &l.Class.ID, &l.Class.Name, &l.Teacher.ID, &l.Teacher.Name, &l.Subject,
			&l.StartsAt, &l.Minutes, &r.status, &r.provider, &r.synced, &r.hosted, &l.TeacherJoinedAt,
			&l.Expected, &l.Attended, &l.Late, &r.marked, &r.ended, &l.RecordedSeconds)
		r.starts, r.minutes = l.StartsAt, l.Minutes
		l.Register, l.State, l.LateMinutes = r.marked, r.state(now), lateBy(l.StartsAt, l.TeacherJoinedAt)
		return l, err
	}
}

// lessons is the school's lessons in the span, the soonest first.
func (h *Handler) lessons(ctx context.Context, school int64, in span, now time.Time) ([]Lesson, error) {
	rows, err := h.pool.Query(ctx, lessonRows+` AND s.scheduled_start >= $3 AND s.scheduled_start < $4
		ORDER BY s.scheduled_start, s.id`, onTimeWithin, school, in.start, in.end)
	if err != nil {
		return nil, fmt.Errorf("the school's lessons: %w", err)
	}
	list, err := pgx.CollectRows(rows, scanLesson(now))
	if err != nil {
		return nil, fmt.Errorf("read the school's lessons: %w", err)
	}
	return list, nil
}

// Attendee is one learner at a lesson.
type Attendee struct {
	Ref
	Status   string     `json:"status"` // present, late, absent, excused
	Marked   bool       `json:"marked"`
	JoinedAt *time.Time `json:"joined_at"`
}

// Detail is GET /api/v1/schools/{school}/lessons/{session}/.
type Detail struct {
	Lesson   Lesson     `json:"lesson"`
	Learners []Attendee `json:"learners"`
}

func (h *Handler) detail(ctx context.Context, school, session int64) (Detail, error) {
	rows, err := h.pool.Query(ctx, lessonRows+` AND s.id = $3`, onTimeWithin, school, session)
	if err != nil {
		return Detail{}, fmt.Errorf("lesson %d: %w", session, err)
	}
	found, err := pgx.CollectRows(rows, scanLesson(h.now()))
	if err != nil {
		return Detail{}, fmt.Errorf("read lesson %d: %w", session, err)
	}
	if len(found) == 0 {
		return Detail{}, errNotFound
	}
	rows, err = h.pool.Query(ctx, `SELECT u.id, u.full_name, q.status, q.marked, q.joined_at
		FROM live_sessions_livesession s JOIN lessons_lesson l ON l.id = s.lesson_id JOIN classes_class c ON c.id = l.parent_class_id
		CROSS JOIN LATERAL `+peopleOf+` q JOIN accounts_user u ON u.id = q.student_id
		WHERE s.id = $2 ORDER BY u.full_name, u.id`, onTimeWithin, session)
	if err != nil {
		return Detail{}, fmt.Errorf("lesson %d's learners: %w", session, err)
	}
	people, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (Attendee, error) {
		var a Attendee
		err := row.Scan(&a.ID, &a.Name, &a.Status, &a.Marked, &a.JoinedAt)
		return a, err
	})
	if err != nil {
		return Detail{}, fmt.Errorf("read lesson %d's learners: %w", session, err)
	}
	return Detail{Lesson: found[0], Learners: append([]Attendee{}, people...)}, nil
}
