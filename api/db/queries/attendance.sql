-- Attendance & QR Access (school admin › Attendance): a school day's registers, gate and lesson scans, staff leave
-- and attendance notices. Days are the school's own (Africa/Kampala).

-- name: AttendanceViewerRoles :many
SELECT role FROM institutions_institutionmembership
WHERE institution_id = $1 AND user_id = $2 AND status = 'active';

-- name: AttendanceBroughtForward :many
-- The figures brought forward for the given days ("day:2026-12-10:students_present"), from every term of the school.
SELECT measure, sum(amount)::bigint AS amount FROM school_brought_forward
WHERE school_id = $1 AND page = 'attendance' AND split_part(measure, ':', 1) = 'day'
  AND split_part(measure, ':', 2) = ANY(sqlc.arg(days)::text[])
GROUP BY measure;

-- name: AttendancePeople :one
-- The school's learners and teaching staff now.
SELECT
  (SELECT count(DISTINCT m.user_id) FROM institutions_institutionmembership m
   WHERE m.institution_id = sqlc.arg(school_id) AND m.status = 'active' AND m.role = 'student')::bigint AS students,
  (SELECT count(DISTINCT m.user_id) FROM institutions_institutionmembership m
   WHERE m.institution_id = sqlc.arg(school_id) AND m.status = 'active' AND m.role = ANY(sqlc.arg(teacher_roles)::text[]))::bigint AS teachers;

-- name: AttendanceRegisterDay :one
-- The day's register marks across the school.
SELECT count(*) FILTER (WHERE status = 'present')::bigint AS present,
       count(*) FILTER (WHERE status = 'late')::bigint AS late,
       count(*) FILTER (WHERE status = 'absent')::bigint AS absent
FROM attendance_dailyregister
WHERE institution_id = sqlc.arg(school_id) AND record_date = sqlc.arg(day)::date;

-- name: AttendanceScanDay :one
-- The day's scans: gate entries and exits, lesson checks, and per person who came in, went out, was late or is
-- still on campus.
WITH day AS (
  SELECT * FROM school_gate_scans
  WHERE school_id = sqlc.arg(school_id) AND (scanned_at AT TIME ZONE 'Africa/Kampala')::date = sqlc.arg(day)::date
), firsts AS (
  SELECT DISTINCT ON (person_id) person_id, person_role, result
  FROM day WHERE mode = 'entry' AND result <> 'denied' ORDER BY person_id, scanned_at
), lasts AS (
  SELECT DISTINCT ON (person_id) person_id, mode
  FROM day WHERE mode IN ('entry', 'exit') AND result <> 'denied' ORDER BY person_id, scanned_at DESC
)
SELECT
  (SELECT count(*) FROM day WHERE mode = 'entry' AND result <> 'denied')::bigint AS gate_in,
  (SELECT count(*) FROM day WHERE mode = 'exit' AND result <> 'denied')::bigint AS gate_out,
  (SELECT count(*) FROM day WHERE mode = 'lesson' AND person_role = 'student')::bigint AS lesson_checks,
  (SELECT count(*) FROM day WHERE mode = 'lesson' AND person_role = 'student' AND result = 'ok')::bigint AS lesson_ok,
  (SELECT count(*) FROM day WHERE mode = 'lesson' AND person_role = 'teacher')::bigint AS teacher_lessons,
  (SELECT count(*) FROM day WHERE mode = 'lesson' AND person_role = 'teacher' AND result = 'ok')::bigint AS teacher_lessons_on_time,
  (SELECT count(DISTINCT person_id) FROM day WHERE result <> 'denied')::bigint AS check_ins,
  (SELECT count(*) FROM firsts WHERE person_role = 'student')::bigint AS students_in,
  (SELECT count(*) FROM firsts WHERE person_role = 'student' AND result = 'ok')::bigint AS students_on_time,
  (SELECT count(DISTINCT person_id) FROM day WHERE person_role = 'student' AND mode = 'exit' AND result <> 'denied')::bigint AS students_out,
  (SELECT count(*) FROM firsts WHERE person_role = 'teacher' AND result = 'ok')::bigint AS teachers_on_time,
  (SELECT count(*) FROM firsts WHERE person_role = 'teacher' AND result = 'late')::bigint AS teachers_late,
  (SELECT count(*) FROM lasts WHERE mode = 'entry')::bigint AS on_campus;

-- name: AttendanceLeaveDay :one
-- Teachers on approved leave on the day.
SELECT count(DISTINCT teacher_id)::bigint FROM school_staff_leave
WHERE school_id = sqlc.arg(school_id) AND sqlc.arg(day)::date BETWEEN starts_on AND ends_on;

-- name: AttendanceGrades :many
-- The day's register by grade: each learner counts in the grade of their home class (their most recent class that
-- is not a subject class).
WITH homes AS (
  SELECT DISTINCT ON (e.student_id) e.student_id, cl.name AS grade, cl.internal_canonical_grade AS rank
  FROM classes_classenrollment e
  JOIN classes_class c ON c.id = e.enrolled_class_id
  JOIN curriculum_classlevel cl ON cl.id = c.class_level_id
  WHERE c.institution_id = sqlc.arg(school_id) AND e.status = 'active' AND c.institution_subject_id IS NULL
  ORDER BY e.student_id, e.enrolled_at DESC, e.id DESC
)
SELECT h.grade::text AS grade, min(h.rank)::int AS rank, count(*)::bigint AS enrolled,
       count(r.id) FILTER (WHERE r.status = 'present')::bigint AS present,
       count(r.id) FILTER (WHERE r.status = 'late')::bigint AS late,
       count(r.id) FILTER (WHERE r.status = 'absent')::bigint AS absent
FROM homes h
LEFT JOIN attendance_dailyregister r
  ON r.student_id = h.student_id AND r.institution_id = sqlc.arg(school_id) AND r.record_date = sqlc.arg(day)::date
GROUP BY h.grade;

-- name: AttendanceLatestScans :many
-- The day's latest gate scans, with who and where they belong: a learner's home class, a teacher's subject.
SELECT s.person_id, u.full_name, s.person_role, s.mode, s.result, s.scanned_at,
       COALESCE(CASE WHEN s.person_role = 'student' THEN
         (SELECT c.title FROM classes_classenrollment e JOIN classes_class c ON c.id = e.enrolled_class_id
          WHERE e.student_id = s.person_id AND e.status = 'active' AND c.institution_id = s.school_id
            AND c.institution_subject_id IS NULL
          ORDER BY e.enrolled_at DESC, e.id DESC LIMIT 1)
       ELSE
         (SELECT COALESCE(NULLIF(isub.custom_name, ''), cs.name) FROM classes_class c
          JOIN institutions_institutionsubject isub ON isub.id = c.institution_subject_id
          JOIN curriculum_subject cs ON cs.id = isub.subject_id
          WHERE c.teacher_id = s.person_id AND c.institution_id = s.school_id
          ORDER BY c.created_at DESC, c.id DESC LIMIT 1)
       END, '')::text AS place
FROM school_gate_scans s
JOIN accounts_user u ON u.id = s.person_id
WHERE s.school_id = sqlc.arg(school_id) AND s.mode IN ('entry', 'exit')
  AND (s.scanned_at AT TIME ZONE 'Africa/Kampala')::date = sqlc.arg(day)::date
ORDER BY s.scanned_at DESC, s.id DESC
LIMIT sqlc.arg(n);

-- name: AttendanceNoticesDay :many
-- The day's attendance notices: exceptions about learners first (lateness, absence, early exits, refused badges),
-- then staff (missed lesson checks, leave), then updates; the newest first within each.
SELECT kind, audience, title, body, sent_at FROM school_attendance_notices
WHERE school_id = sqlc.arg(school_id) AND (sent_at AT TIME ZONE 'Africa/Kampala')::date = sqlc.arg(day)::date
  AND audience <> 'school'
ORDER BY array_position(ARRAY['late', 'absent', 'early_exit', 'denied', 'lesson', 'leave', 'update']::text[], kind),
         sent_at DESC, id DESC
LIMIT sqlc.arg(n);

-- name: AttendanceNoticeCounts :one
-- How many notices went to parents and to teachers on the day, and the day's latest announcement to the school.
SELECT count(*) FILTER (WHERE audience = 'parent')::bigint AS parents,
       count(*) FILTER (WHERE audience = 'teacher')::bigint AS teachers,
       COALESCE((SELECT n.title FROM school_attendance_notices n
                 WHERE n.school_id = sqlc.arg(school_id) AND n.audience = 'school'
                   AND (n.sent_at AT TIME ZONE 'Africa/Kampala')::date = sqlc.arg(day)::date
                 ORDER BY n.sent_at DESC, n.id DESC LIMIT 1), '')::text AS announcement
FROM school_attendance_notices
WHERE school_id = sqlc.arg(school_id) AND (sent_at AT TIME ZONE 'Africa/Kampala')::date = sqlc.arg(day)::date;

-- name: AttendanceStaffDay :many
-- Each of the school's teaching staff on the day: their first gate entry (on time or late) and whether they are on
-- approved leave, by name.
SELECT u.id, u.full_name, coalesce(f.result, '')::text AS arrival, f.scanned_at AS arrived,
  EXISTS (SELECT 1 FROM school_staff_leave l WHERE l.school_id = m.institution_id AND l.teacher_id = u.id
          AND sqlc.arg(day)::date BETWEEN l.starts_on AND l.ends_on) AS on_leave
FROM (SELECT DISTINCT institution_id, user_id FROM institutions_institutionmembership
      WHERE institution_id = sqlc.arg(school_id) AND status = 'active' AND role = ANY(sqlc.arg(teacher_roles)::text[])) m
JOIN accounts_user u ON u.id = m.user_id
LEFT JOIN LATERAL (
  SELECT s.result, s.scanned_at FROM school_gate_scans s
  WHERE s.school_id = m.institution_id AND s.person_id = u.id AND s.mode = 'entry' AND s.result <> 'denied'
    AND (s.scanned_at AT TIME ZONE 'Africa/Kampala')::date = sqlc.arg(day)::date
  ORDER BY s.scanned_at LIMIT 1) f ON true
ORDER BY u.full_name, u.id
LIMIT sqlc.arg(n);
