-- The QR Scanner (school admin › Scan): reading badges at the gate and at lessons, manual check-ins, and printing
-- badges. Days are the school's own (Africa/Kampala).

-- name: ScanPerson :one
-- Who a badge or a manual check-in names, as the school knows them: a learner, a teacher, or neither (role ''), with
-- a learner's home class and a teacher's latest subject.
SELECT u.id, u.full_name::text AS full_name,
  COALESCE((SELECT CASE WHEN bool_or(m.role = 'student') THEN 'student'
                        WHEN bool_or(m.role = ANY(sqlc.arg(teacher_roles)::text[])) THEN 'teacher' END
            FROM institutions_institutionmembership m
            WHERE m.institution_id = sqlc.arg(school_id) AND m.user_id = u.id AND m.status = 'active'), '')::text AS role,
  COALESCE((SELECT c.title FROM classes_classenrollment e JOIN classes_class c ON c.id = e.enrolled_class_id
            WHERE e.student_id = u.id AND e.status = 'active' AND c.institution_id = sqlc.arg(school_id)
              AND c.institution_subject_id IS NULL
            ORDER BY e.enrolled_at DESC, e.id DESC LIMIT 1), '')::text AS home_class,
  COALESCE((SELECT COALESCE(NULLIF(isub.custom_name, ''), cs.name) FROM classes_class c
            JOIN institutions_institutionsubject isub ON isub.id = c.institution_subject_id
            JOIN curriculum_subject cs ON cs.id = isub.subject_id
            WHERE c.teacher_id = u.id AND c.institution_id = sqlc.arg(school_id)
            ORDER BY c.created_at DESC, c.id DESC LIMIT 1), '')::text AS subject
FROM accounts_user u WHERE u.id = sqlc.arg(person_id);

-- name: BadgeState :one
-- A person's badge at a school: its current version and when it was revoked, if it was.
SELECT COALESCE(b.version, 1)::int AS version, b.revoked_at
FROM (SELECT 1) one
LEFT JOIN school_badges b ON b.school_id = sqlc.arg(school_id) AND b.person_id = sqlc.arg(person_id);

-- name: GateHours :one
-- The school's day in minutes after midnight, with the defaults for a school that hasn't set it.
SELECT (extract(hour FROM COALESCE(h.students_due, '07:30'::time)) * 60 + extract(minute FROM COALESCE(h.students_due, '07:30'::time)))::int AS students_due,
       (extract(hour FROM COALESCE(h.staff_due, '07:30'::time)) * 60 + extract(minute FROM COALESCE(h.staff_due, '07:30'::time)))::int AS staff_due,
       (extract(hour FROM COALESCE(h.dismissal, '16:30'::time)) * 60 + extract(minute FROM COALESCE(h.dismissal, '16:30'::time)))::int AS dismissal,
       COALESCE(h.grace_minutes, 5)::int AS grace_minutes
FROM (SELECT 1) one
LEFT JOIN school_gate_hours h ON h.school_id = sqlc.arg(school_id);

-- name: LessonFor :one
-- The timetabled lesson a person is in at a time: one a teacher teaches, or one of a learner's classes, from
-- fifteen minutes before it starts until it ends, in a term that covers the day.
SELECT s.id, s.assigned_class_id, c.title::text AS class_title,
       COALESCE(NULLIF(isub.custom_name, ''), cs.name, slot_subject.name, '')::text AS subject,
       COALESCE(r.name, '')::text AS room, COALESCE(t.full_name, '')::text AS teacher,
       (extract(hour FROM s.start_time) * 60 + extract(minute FROM s.start_time))::int AS start_minute
FROM scheduling_timetableslot s
JOIN classes_class c ON c.id = s.assigned_class_id
JOIN scheduling_academicterm term ON term.id = s.term_id
LEFT JOIN institutions_institutionsubject isub ON isub.id = c.institution_subject_id
LEFT JOIN curriculum_subject cs ON cs.id = isub.subject_id
LEFT JOIN curriculum_subject slot_subject ON slot_subject.id = s.subject_id
LEFT JOIN scheduling_room r ON r.id = s.room_id
LEFT JOIN accounts_user t ON t.id = s.teacher_id
WHERE s.institution_id = sqlc.arg(school_id) AND s.is_active AND NOT s.is_draft
  AND s.day_of_week = sqlc.arg(day_of_week)::int
  AND sqlc.arg(on_date)::date BETWEEN term.start_date AND term.end_date
  AND sqlc.arg(at_time)::time BETWEEN s.start_time - interval '15 minutes' AND s.end_time
  AND (s.teacher_id = sqlc.arg(person_id)::bigint
       OR EXISTS (SELECT 1 FROM classes_classenrollment e
                  WHERE e.enrolled_class_id = s.assigned_class_id AND e.status = 'active'
                    AND e.student_id = sqlc.arg(person_id)::bigint))
ORDER BY (s.teacher_id IS NOT DISTINCT FROM sqlc.arg(person_id)::bigint) DESC, s.start_time
LIMIT 1;

-- name: SchoolLessonNow :one
-- The lesson the scanner's Lesson Check is for: the signed-in teacher's own lesson on now or next today, else the
-- school's lesson on now or starting next today.
SELECT s.id, c.title::text AS class_title,
       COALESCE(NULLIF(isub.custom_name, ''), cs.name, slot_subject.name, '')::text AS subject,
       COALESCE(r.name, '')::text AS room, COALESCE(t.full_name, '')::text AS teacher,
       (extract(hour FROM s.start_time) * 60 + extract(minute FROM s.start_time))::int AS start_minute
FROM scheduling_timetableslot s
JOIN classes_class c ON c.id = s.assigned_class_id
JOIN scheduling_academicterm term ON term.id = s.term_id
LEFT JOIN institutions_institutionsubject isub ON isub.id = c.institution_subject_id
LEFT JOIN curriculum_subject cs ON cs.id = isub.subject_id
LEFT JOIN curriculum_subject slot_subject ON slot_subject.id = s.subject_id
LEFT JOIN scheduling_room r ON r.id = s.room_id
LEFT JOIN accounts_user t ON t.id = s.teacher_id
WHERE s.institution_id = sqlc.arg(school_id) AND s.is_active AND NOT s.is_draft
  AND s.day_of_week = sqlc.arg(day_of_week)::int
  AND sqlc.arg(on_date)::date BETWEEN term.start_date AND term.end_date
  AND s.end_time >= sqlc.arg(at_time)::time
ORDER BY (s.teacher_id IS NOT DISTINCT FROM sqlc.arg(viewer_id)::bigint) DESC, s.start_time, c.title
LIMIT 1;

-- name: EarlierScan :one
-- The person's first counted scan of the day in this mode (and, for a lesson check, this lesson's class), so a
-- second scan isn't counted twice.
SELECT result, scanned_at FROM school_gate_scans
WHERE school_id = sqlc.arg(school_id) AND person_id = sqlc.arg(person_id) AND mode = sqlc.arg(mode)
  AND result <> 'denied'
  AND (scanned_at AT TIME ZONE 'Africa/Kampala')::date = sqlc.arg(day)::date
  AND (sqlc.narg(class_id)::bigint IS NULL OR class_id = sqlc.narg(class_id)::bigint)
ORDER BY scanned_at LIMIT 1;

-- name: LateEntriesThisWeek :one
-- How many times a learner came in late at the gate this week (Monday on), before this scan.
SELECT count(*)::bigint FROM school_gate_scans
WHERE school_id = sqlc.arg(school_id) AND person_id = sqlc.arg(person_id) AND mode = 'entry' AND result = 'late'
  AND (scanned_at AT TIME ZONE 'Africa/Kampala')::date >= sqlc.arg(week_start)::date
  AND scanned_at < sqlc.arg(before);

-- name: RecordScan :one
-- Records a scan. A scanner sending the same scan again (same client_key) changes nothing: no row comes back.
INSERT INTO school_gate_scans (school_id, person_id, person_role, mode, result, class_id, manual_reason, scanned_at,
  scanned_by, client_key)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
ON CONFLICT (school_id, client_key) DO NOTHING
RETURNING id;

-- name: RegisterFromGate :exec
-- A learner who came through the gate is marked in the day's register, unless someone has marked them already.
INSERT INTO attendance_dailyregister (institution_id, term_id, student_id, record_date, status, notes, recorded_by_id, created_at)
VALUES (sqlc.arg(school_id), sqlc.arg(term_id), sqlc.arg(student_id), sqlc.arg(day)::date, sqlc.arg(status),
        'Gate scan', sqlc.arg(recorded_by), now())
ON CONFLICT (student_id, record_date) DO NOTHING;

-- name: AddAttendanceNotice :exec
INSERT INTO school_attendance_notices (school_id, audience, kind, title, body, person_id, sent_at)
VALUES ($1, $2, $3, $4, $5, $6, $7);

-- name: ScannerToday :one
-- What this scanner counted today: verified, late or flagged, and refused.
SELECT count(*) FILTER (WHERE result = 'ok')::bigint AS ok,
       count(*) FILTER (WHERE result = 'late')::bigint AS late,
       count(*) FILTER (WHERE result = 'denied')::bigint AS denied
FROM school_gate_scans
WHERE school_id = sqlc.arg(school_id) AND scanned_by = sqlc.arg(scanner_id)
  AND (scanned_at AT TIME ZONE 'Africa/Kampala')::date = sqlc.arg(day)::date;

-- name: ScannerRecent :many
-- This scanner's latest scans today, newest first.
SELECT s.id, s.person_id, u.full_name::text AS full_name, s.mode, s.result, s.scanned_at
FROM school_gate_scans s JOIN accounts_user u ON u.id = s.person_id
WHERE s.school_id = sqlc.arg(school_id) AND s.scanned_by = sqlc.arg(scanner_id)
  AND (s.scanned_at AT TIME ZONE 'Africa/Kampala')::date = sqlc.arg(day)::date
ORDER BY s.scanned_at DESC, s.id DESC
LIMIT sqlc.arg(n);

-- name: ScanSearch :many
-- Manual check-in: the school's learners and teachers whose name matches, learners first.
SELECT u.id, u.full_name::text AS full_name, bool_or(m.role = 'student')::boolean AS student,
       COALESCE((SELECT c.title FROM classes_classenrollment e JOIN classes_class c ON c.id = e.enrolled_class_id
                 WHERE e.student_id = u.id AND e.status = 'active' AND c.institution_id = sqlc.arg(school_id)
                   AND c.institution_subject_id IS NULL
                 ORDER BY e.enrolled_at DESC, e.id DESC LIMIT 1), '')::text AS home_class,
       COALESCE((SELECT COALESCE(NULLIF(isub.custom_name, ''), cs.name) FROM classes_class c
                 JOIN institutions_institutionsubject isub ON isub.id = c.institution_subject_id
                 JOIN curriculum_subject cs ON cs.id = isub.subject_id
                 WHERE c.teacher_id = u.id AND c.institution_id = sqlc.arg(school_id)
                 ORDER BY c.created_at DESC, c.id DESC LIMIT 1), '')::text AS subject
FROM institutions_institutionmembership m JOIN accounts_user u ON u.id = m.user_id
WHERE m.institution_id = sqlc.arg(school_id) AND m.status = 'active'
  AND (m.role = 'student' OR m.role = ANY(sqlc.arg(teacher_roles)::text[]))
  AND u.full_name ILIKE '%' || sqlc.arg(q)::text || '%'
GROUP BY u.id, u.full_name
ORDER BY bool_or(m.role = 'student') DESC, u.full_name
LIMIT sqlc.arg(n);

-- name: BadgeRoll :many
-- Print QR IDs: every learner and teacher on the roll whose badge isn't revoked, teachers first, by name.
SELECT u.id, u.full_name::text AS full_name, bool_or(m.role = 'student')::boolean AS student,
       COALESCE(max(b.version), 1)::int AS version,
       COALESCE((SELECT c.title FROM classes_classenrollment e JOIN classes_class c ON c.id = e.enrolled_class_id
                 WHERE e.student_id = u.id AND e.status = 'active' AND c.institution_id = sqlc.arg(school_id)
                   AND c.institution_subject_id IS NULL
                 ORDER BY e.enrolled_at DESC, e.id DESC LIMIT 1), '')::text AS home_class,
       COALESCE((SELECT COALESCE(NULLIF(isub.custom_name, ''), cs.name) FROM classes_class c
                 JOIN institutions_institutionsubject isub ON isub.id = c.institution_subject_id
                 JOIN curriculum_subject cs ON cs.id = isub.subject_id
                 WHERE c.teacher_id = u.id AND c.institution_id = sqlc.arg(school_id)
                 ORDER BY c.created_at DESC, c.id DESC LIMIT 1), '')::text AS subject
FROM institutions_institutionmembership m
JOIN accounts_user u ON u.id = m.user_id
LEFT JOIN school_badges b ON b.school_id = m.institution_id AND b.person_id = u.id
WHERE m.institution_id = sqlc.arg(school_id) AND m.status = 'active'
  AND (m.role = 'student' OR m.role = ANY(sqlc.arg(teacher_roles)::text[]))
GROUP BY u.id, u.full_name
HAVING bool_and(b.revoked_at IS NULL)
ORDER BY bool_or(m.role = 'student'), u.full_name
LIMIT sqlc.arg(n);
