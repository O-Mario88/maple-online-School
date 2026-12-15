package livesessions

import (
	"context"
	"fmt"
	"net/http"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
)

// kampala is the day Maple's live classes are counted in.
var kampala = mustZone("Africa/Kampala")

func mustZone(name string) *time.Location {
	loc, err := time.LoadLocation(name)
	if err != nil {
		return time.FixedZone("EAT", 3*60*60)
	}
	return loc
}

// summaryBuckets is how many days, weeks or months the attendance summary shows, the current one last.
var summaryBuckets = map[string]int{"day": 14, "week": 12, "month": 12}

// AttendanceBucket is one day, week or month of live classes: the classes held, the attendances (a learner marked
// present or late at a class) and the different learners who attended.
type AttendanceBucket struct {
	Start       string `json:"start"` // the first day, YYYY-MM-DD in Kampala
	Classes     int    `json:"classes"`
	Attendances int    `json:"attendances"`
	Learners    int    `json:"learners"`
}

// AttendanceSummary is live-class attendance over the last days, weeks or months.
type AttendanceSummary struct {
	Period           string             `json:"period"`
	Buckets          []AttendanceBucket `json:"buckets"`
	TotalClasses     int                `json:"total_classes"`
	TotalAttendances int                `json:"total_attendances"`
	TotalLearners    int                `json:"total_learners"`
	// Groups splits the whole span's counts by class, level, subject and teacher, the most attended first.
	Groups map[string][]AttendanceGroup `json:"groups"`
}

// AttendanceGroup is the span's live classes of one class, level, subject or teacher.
type AttendanceGroup struct {
	ID          int64  `json:"id"`
	Name        string `json:"name"`
	Classes     int    `json:"classes"`
	Attendances int    `json:"attendances"`
	Learners    int    `json:"learners"`
}

// attendanceGroupings are the ways a summary's span is split.
var attendanceGroupings = []string{"class", "level", "subject", "teacher"}

// attendanceSummary counts live-class attendance by day, week or month: Maple's admins see every class, a school's
// leaders their school's, a teacher the classes they teach.
func (h *Handler) attendanceSummary(w http.ResponseWriter, r *http.Request) {
	v, ok := h.viewer(w, r)
	if !ok {
		return
	}
	if v.Role != "admin" && len(v.Leaders) == 0 && len(v.Teachers) == 0 {
		forbidden(w, "Only Maple's admins, school leaders and teachers see live-class attendance.")
		return
	}
	period := r.URL.Query().Get("period")
	if period == "" {
		period = "day"
	}
	n, ok := summaryBuckets[period]
	if !ok {
		badRequest(w, "period must be day, week or month.")
		return
	}
	sum, err := h.store.AttendanceSummary(r.Context(), v, period, n, time.Now())
	if err != nil {
		serverError(w, "attendance summary", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, sum)
}

// AttendanceSummary counts the viewer's live classes held from the start of the n-th last period up to now.
func (s *PostgresStore) AttendanceSummary(ctx context.Context, v Viewer, period string, n int, now time.Time) (AttendanceSummary, error) {
	const scope = `FROM live_sessions_livesession ls
		JOIN lessons_lesson l ON l.id = ls.lesson_id
		JOIN classes_class c ON c.id = l.parent_class_id
		WHERE ls.status <> 'cancelled' AND ls.scheduled_start IS NOT NULL
		  AND ls.scheduled_start >= $5 AND ls.scheduled_start <= $6
		  AND ($1 OR c.institution_id = ANY($2::bigint[]) OR (c.teacher_id = $3 AND c.institution_id = ANY($4::bigint[])))`
	local := now.In(kampala)
	first := periodStart(period, local, n-1)
	args := []any{v.Role == "admin", v.Leaders, v.UserID, v.Teachers, first, now, period}
	rows, err := s.pool.Query(ctx, `WITH held AS (
		  SELECT ls.lesson_id, date_trunc($7, ls.scheduled_start AT TIME ZONE 'Africa/Kampala')::date AS bucket `+scope+`)
		SELECT h.bucket::text, count(DISTINCT h.lesson_id), count(a.id), count(DISTINCT a.student_id)
		FROM held h LEFT JOIN lessons_lessonattendance a ON a.lesson_id = h.lesson_id AND a.status IN ('present', 'late')
		GROUP BY h.bucket`, args...)
	if err != nil {
		return AttendanceSummary{}, fmt.Errorf("attendance by %s: %w", period, err)
	}
	counted, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (AttendanceBucket, error) {
		var b AttendanceBucket
		err := r.Scan(&b.Start, &b.Classes, &b.Attendances, &b.Learners)
		return b, err
	})
	if err != nil {
		return AttendanceSummary{}, fmt.Errorf("read attendance by %s: %w", period, err)
	}
	byStart := map[string]AttendanceBucket{}
	for _, b := range counted {
		byStart[b.Start] = b
	}
	sum := AttendanceSummary{Period: period, Buckets: make([]AttendanceBucket, 0, n)}
	for i := n - 1; i >= 0; i-- {
		start := periodStart(period, local, i).Format(time.DateOnly)
		b, ok := byStart[start]
		if !ok {
			b = AttendanceBucket{Start: start}
		}
		sum.Buckets = append(sum.Buckets, b)
		sum.TotalClasses += b.Classes
		sum.TotalAttendances += b.Attendances
	}
	err = s.pool.QueryRow(ctx, `SELECT count(DISTINCT a.student_id)
		FROM lessons_lessonattendance a WHERE a.status IN ('present', 'late') AND a.lesson_id IN (SELECT ls.lesson_id `+scope+`)`,
		args[:6]...).Scan(&sum.TotalLearners)
	if err != nil {
		return AttendanceSummary{}, fmt.Errorf("learners who attended: %w", err)
	}
	sum.Groups, err = s.attendanceGroups(ctx, scope, args[:6])
	if err != nil {
		return AttendanceSummary{}, err
	}
	return sum, nil
}

// attendanceGroups counts the classes held in scope, and their attendances and learners, by class, level, subject
// (a class with none counts under "No subject") and teacher.
func (s *PostgresStore) attendanceGroups(ctx context.Context, scope string, args []any) (map[string][]AttendanceGroup, error) {
	rows, err := s.pool.Query(ctx, `WITH held AS (SELECT ls.lesson_id, c.id AS class_id `+scope+`),
		marked AS (
		  SELECT h.lesson_id, c.id AS cid, c.title AS cname, cl.id AS lid, cl.name AS lname,
		         coalesce(os.subject_id, 0) AS sid, coalesce(nullif(os.custom_name, ''), cs.name, 'No subject') AS sname,
		         u.id AS tid, coalesce(nullif(u.full_name, ''), 'Teacher') AS tname, a.id AS aid, a.student_id
		  FROM held h
		  JOIN classes_class c ON c.id = h.class_id
		  JOIN curriculum_classlevel cl ON cl.id = c.class_level_id
		  LEFT JOIN institutions_institutionsubject os ON os.id = c.institution_subject_id
		  LEFT JOIN curriculum_subject cs ON cs.id = os.subject_id
		  JOIN accounts_user u ON u.id = c.teacher_id
		  LEFT JOIN lessons_lessonattendance a ON a.lesson_id = h.lesson_id AND a.status IN ('present', 'late'))
		SELECT g, id, name, count(DISTINCT lesson_id), count(aid), count(DISTINCT student_id) FROM (
		  SELECT 'class' AS g, cid AS id, cname AS name, lesson_id, aid, student_id FROM marked
		  UNION ALL SELECT 'level', lid, lname, lesson_id, aid, student_id FROM marked
		  UNION ALL SELECT 'subject', sid, sname, lesson_id, aid, student_id FROM marked
		  UNION ALL SELECT 'teacher', tid, tname, lesson_id, aid, student_id FROM marked) x
		GROUP BY g, id, name ORDER BY g, count(aid) DESC, name`, args...)
	if err != nil {
		return nil, fmt.Errorf("attendance groups: %w", err)
	}
	groups := make(map[string][]AttendanceGroup, len(attendanceGroupings))
	for _, g := range attendanceGroupings {
		groups[g] = []AttendanceGroup{}
	}
	var (
		by  string
		row AttendanceGroup
	)
	_, err = pgx.ForEachRow(rows, []any{&by, &row.ID, &row.Name, &row.Classes, &row.Attendances, &row.Learners}, func() error {
		groups[by] = append(groups[by], row)
		return nil
	})
	if err != nil {
		return nil, fmt.Errorf("read attendance groups: %w", err)
	}
	return groups, nil
}

// periodStart is the start (in Kampala) of the day, week (from Monday) or month back periods before t's.
func periodStart(period string, t time.Time, back int) time.Time {
	day := time.Date(t.Year(), t.Month(), t.Day(), 0, 0, 0, 0, kampala)
	switch period {
	case "week":
		monday := day.AddDate(0, 0, -((int(day.Weekday()) + 6) % 7))
		return monday.AddDate(0, 0, -7*back)
	case "month":
		return time.Date(t.Year(), t.Month()-time.Month(back), 1, 0, 0, 0, 0, kampala)
	default:
		return day.AddDate(0, 0, -back)
	}
}
