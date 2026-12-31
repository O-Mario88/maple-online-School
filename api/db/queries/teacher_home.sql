-- A teacher's home (internal/teacherhome): works for both independent teachers (no school
-- membership required) and school teachers.

-- name: TeacherHasActiveSchool :one
SELECT EXISTS (
    SELECT 1 FROM institutions_institutionmembership
    WHERE user_id = $1 AND status = 'active'
      AND role = ANY(sqlc.arg(staff_roles)::text[])
)::boolean;

-- name: TeacherActiveTerm :one
-- The active academic term of a school the teacher works at, if any.
SELECT t.start_date, t.end_date
FROM scheduling_academicterm t
JOIN institutions_institutionmembership m
  ON m.institution_id = t.institution_id AND m.user_id = $1 AND m.status = 'active'
WHERE t.start_date <= sqlc.arg(on_date)::date AND t.end_date >= sqlc.arg(on_date)::date
  -- Workspace (internal/teacherscope): 0 = any school, -1 = personal (no school term), else that school.
  AND (sqlc.arg(workspace_school)::bigint = 0 OR t.institution_id = sqlc.arg(workspace_school)::bigint)
ORDER BY t.is_active DESC, t.start_date DESC
LIMIT 1;

-- name: TeacherFirstClassID :one
SELECT id FROM classes_class
WHERE teacher_id = $1 AND (sqlc.arg(workspace_school)::bigint = 0 OR institution_id = sqlc.arg(workspace_school)::bigint)
ORDER BY id LIMIT 1;

-- name: TeacherClassForIntervention :one
SELECT id, institution_id, title FROM classes_class WHERE id = $1 AND teacher_id = $2;

-- name: TeacherUngradedStats :one
-- Submissions to the teacher's assessments that have not been graded yet, plus how many are past due.
SELECT count(*)::int AS total,
       count(*) FILTER (WHERE a.due_at IS NOT NULL AND a.due_at < now())::int AS overdue
FROM assessments_submission s
JOIN assessments_assessment a ON a.id = s.assessment_id
WHERE a.created_by_id = $1
  AND s.status NOT IN ('graded', 'returned') -- returned work is the learner's to do
  AND NOT EXISTS (SELECT 1 FROM grading_graderecord g WHERE g.submission_id = s.id)
  -- Workspace, as ListTeacherGradingAssignments: the school of the work's term or group.
  AND (sqlc.arg(workspace_school)::bigint = 0
       OR (sqlc.arg(workspace_school)::bigint = -1 AND a.term_id IS NULL AND a.target_group_id IS NULL
           AND NOT EXISTS (SELECT 1 FROM assessment_classes wa JOIN classes_class wc ON wc.id = wa.class_id
                           WHERE wa.assessment_id = a.id AND wc.institution_id IS NOT NULL))
       OR EXISTS (SELECT 1 FROM scheduling_academicterm wt
                  WHERE wt.id = a.term_id AND wt.institution_id = sqlc.arg(workspace_school)::bigint)
       OR EXISTS (SELECT 1 FROM assessments_assignmenttargetgroup wg
                  WHERE wg.id = a.target_group_id AND wg.institution_id = sqlc.arg(workspace_school)::bigint)
       OR EXISTS (SELECT 1 FROM assessment_classes wa JOIN classes_class wc ON wc.id = wa.class_id
                  WHERE wa.assessment_id = a.id AND wc.institution_id = sqlc.arg(workspace_school)::bigint));

-- name: TeacherUnreadMessages :one
-- Conversations assigned to the teacher whose latest message came from someone else, by the Messages page's
-- rule: not archived by the teacher, and not read since that message.
SELECT count(*)::int
FROM msg_threads t
JOIN LATERAL (
    SELECT m.author_id, m.created_at
    FROM msg_messages m
    WHERE m.thread_id = t.id
    ORDER BY m.created_at DESC, m.id DESC
    LIMIT 1
) lm ON true
LEFT JOIN msg_thread_state ts ON ts.thread_id = t.id AND ts.user_id = $1
WHERE t.staff_id = $1 AND lm.author_id <> $1
  AND NOT COALESCE(ts.archived, false)
  AND (ts.last_read_at IS NULL OR ts.last_read_at < lm.created_at);

-- name: TeacherPendingTutoring :one
SELECT count(*)::int
FROM tutor_bookings
WHERE tutor_id = $1 AND status = 'requested';

-- name: TeacherScheduleRange :many
-- Every live class, open class, bootcamp session and scheduled 1-on-1 tutoring session this teacher
-- hosts within [from_at, to_at), ordered by start time.
SELECT x.source::text AS source,
       x.item_id::bigint AS item_id,
       x.title::text AS title,
       x.subject::text AS subject,
       x.kind::text AS kind,
       x.starts_at::timestamptz AS starts_at,
       x.duration_minutes::int AS duration_minutes,
       x.enrolled::int AS enrolled,
       x.meeting_link::text AS meeting_link,
       x.photo_asset::text AS photo_asset
FROM (
    SELECT 'live_session' AS source,
           s.id AS item_id,
           l.title AS title,
           COALESCE(NULLIF(isub.custom_name, ''), cs.name, c.title)::text AS subject,
           'Live class' AS kind,
           s.scheduled_start AS starts_at,
           s.duration_minutes AS duration_minutes,
           GREATEST(
               s.enrolled_count,
               (SELECT count(*)::int FROM classes_classenrollment e WHERE e.enrolled_class_id = c.id AND e.status = 'active')
           ) AS enrolled,
           s.meeting_link AS meeting_link,
           ''::text AS photo_asset
    FROM live_sessions_livesession s
    JOIN lessons_lesson l ON l.id = s.lesson_id
    JOIN classes_class c ON c.id = l.parent_class_id
    LEFT JOIN institutions_institutionsubject isub ON isub.id = c.institution_subject_id
    LEFT JOIN curriculum_subject cs ON cs.id = isub.subject_id
    WHERE c.teacher_id = sqlc.arg(teacher_id)
      AND s.status <> 'cancelled'
      AND s.scheduled_start IS NOT NULL
      AND s.scheduled_start >= sqlc.arg(from_at)::timestamptz
      AND s.scheduled_start < sqlc.arg(to_at)::timestamptz

    UNION ALL

    SELECT 'open_class' AS source,
           o.id AS item_id,
           o.title AS title,
           o.subject AS subject,
           CASE WHEN o.kind = 'help' THEN 'Group Session' ELSE 'Live class' END AS kind,
           o.starts_at AS starts_at,
           o.minutes AS duration_minutes,
           (SELECT count(*)::int FROM open_class_saves v WHERE v.class_id = o.id) AS enrolled,
           o.meeting_link AS meeting_link,
           COALESCE(o.photo_asset, '')::text AS photo_asset
    FROM open_classes o
    WHERE o.host_id = sqlc.arg(teacher_id)
      AND o.published
      AND o.starts_at >= sqlc.arg(from_at)::timestamptz
      AND o.starts_at < sqlc.arg(to_at)::timestamptz

    UNION ALL

    SELECT 'bootcamp_session' AS source,
           bs.id AS item_id,
           bs.title AS title,
           b.subject AS subject,
           'Bootcamp' AS kind,
           bs.starts_at AS starts_at,
           bs.minutes AS duration_minutes,
           (SELECT count(*)::int FROM bootcamp_enrolments be WHERE be.bootcamp_id = b.id) AS enrolled,
           bs.meeting_link AS meeting_link,
           ''::text AS photo_asset
    FROM bootcamp_sessions bs
    JOIN bootcamps b ON b.id = bs.bootcamp_id
    WHERE b.host_id = sqlc.arg(teacher_id)
      AND b.published
      AND bs.starts_at >= sqlc.arg(from_at)::timestamptz
      AND bs.starts_at < sqlc.arg(to_at)::timestamptz

    UNION ALL

    -- Booked times outside the teacher's own sessions; a group class's learners at one time are one item.
    SELECT 'tutoring' AS source,
           min(tb.id) AS item_id,
           tb.subject AS title,
           tb.subject AS subject,
           CASE WHEN tb.kind = 'group' THEN 'Group Tutoring' ELSE '1-on-1 Tutoring' END AS kind,
           tb.starts_at AS starts_at,
           max(tb.minutes) AS duration_minutes,
           count(*)::int AS enrolled,
           p.meeting_link AS meeting_link,
           ''::text AS photo_asset
    FROM tutor_bookings tb
    JOIN tutor_profiles p ON p.user_id = tb.tutor_id
    WHERE tb.tutor_id = sqlc.arg(teacher_id)
      AND tb.session_id IS NULL
      AND tb.status = 'booked'
      AND tb.starts_at IS NOT NULL
      AND tb.starts_at >= sqlc.arg(from_at)::timestamptz
      AND tb.starts_at < sqlc.arg(to_at)::timestamptz
    GROUP BY tb.subject, tb.kind, tb.starts_at, p.meeting_link, CASE WHEN tb.kind = 'group' THEN 0 ELSE tb.id END

    UNION ALL

    -- Sessions the teacher created, once each, with how many of the seats are paid for.
    SELECT 'tutoring_session' AS source,
           ts.id AS item_id,
           ts.title AS title,
           ts.title AS subject,
           CASE WHEN ts.kind = 'group'
                THEN 'Group Tutoring (' || (SELECT count(*) FROM tutor_bookings b WHERE b.session_id = ts.id AND b.status = 'booked') || ' of ' || ts.seats || ')'
                ELSE '1-on-1 Tutoring' END AS kind,
           ts.starts_at AS starts_at,
           ts.minutes AS duration_minutes,
           (SELECT count(*)::int FROM tutor_bookings b WHERE b.session_id = ts.id AND b.status = 'booked') AS enrolled,
           p.meeting_link AS meeting_link,
           ''::text AS photo_asset
    FROM tutoring_sessions ts
    JOIN tutor_profiles p ON p.user_id = ts.tutor_id
    WHERE ts.tutor_id = sqlc.arg(teacher_id)
      AND ts.starts_at >= sqlc.arg(from_at)::timestamptz
      AND ts.starts_at < sqlc.arg(to_at)::timestamptz
) x
ORDER BY x.starts_at ASC, x.item_id ASC
LIMIT 40;

-- name: TeacherLearnerSignals :many
-- Active learners across all classes taught by this teacher, with their 30-day attendance,
-- assessment completion, subject/assessment average, and most recent intervention.
SELECT u.id AS student_id,
       u.full_name,
       c.id AS class_id,
       c.title AS class_title,
       c.institution_id AS school_id,
       (SELECT count(*) FROM attendance_dailyregister r
        WHERE r.student_id = u.id AND r.institution_id = c.institution_id
          AND r.record_date >= sqlc.arg(since)::date)::int AS days_marked,
       (SELECT count(*) FROM attendance_dailyregister r
        WHERE r.student_id = u.id AND r.institution_id = c.institution_id
          AND r.record_date >= sqlc.arg(since)::date
          AND r.status IN ('present', 'late'))::int AS days_attended,
       -- Only the work set for this class (assessment_classes), directly or through one of its class spaces, and
       -- already due: work not due yet, or with no due day, can't be late, and a learner who joined after the due day
       -- missed nothing.
       (SELECT count(*) FROM assessments_assessment a
        WHERE a.created_by_id = sqlc.arg(teacher_id) AND a.is_published AND a.due_at < sqlc.arg(due_before)::timestamptz
          AND EXISTS (SELECT 1 FROM assessment_classes t LEFT JOIN teacher_class_spaces sp ON sp.id = t.space_id
                      WHERE t.assessment_id = a.id AND COALESCE(t.class_id, sp.class_id) = c.id)
          AND (a.due_at >= e.enrolled_at OR EXISTS (SELECT 1 FROM assessments_submission s WHERE s.assessment_id = a.id AND s.student_id = u.id)))::int AS work_set,
       (SELECT count(*) FROM assessments_submission s
        JOIN assessments_assessment a ON a.id = s.assessment_id
        WHERE s.student_id = u.id AND a.created_by_id = sqlc.arg(teacher_id) AND a.is_published
          AND a.due_at < sqlc.arg(due_before)::timestamptz
          AND EXISTS (SELECT 1 FROM assessment_classes t LEFT JOIN teacher_class_spaces sp ON sp.id = t.space_id
                      WHERE t.assessment_id = a.id AND COALESCE(t.class_id, sp.class_id) = c.id))::int AS work_done,
       COALESCE(
           (SELECT sg.total_score::float8 / 100.0
            FROM grading_subjectgrade sg
            WHERE sg.student_id = u.id AND sg.assigned_class_id = c.id
            ORDER BY sg.finalized_at DESC NULLS LAST, sg.id DESC
            LIMIT 1),
           (SELECT sum(g.score) / NULLIF(sum(a.max_score), 0)
            FROM grading_graderecord g
            JOIN assessments_submission s ON s.id = g.submission_id
            JOIN assessments_assessment a ON a.id = s.assessment_id
            WHERE s.student_id = u.id AND a.created_by_id = sqlc.arg(teacher_id)),
           -1
       )::float8 AS average,
       (SELECT max(i.created_at) FROM insight_interventions i
        WHERE i.student_id = u.id AND i.class_id = c.id)::timestamptz AS last_intervention_at
FROM classes_class c
JOIN classes_classenrollment e ON e.enrolled_class_id = c.id AND e.status = 'active'
JOIN accounts_user u ON u.id = e.student_id AND u.is_active
WHERE c.teacher_id = sqlc.arg(teacher_id)
  AND (sqlc.arg(workspace_school)::bigint = 0 OR c.institution_id = sqlc.arg(workspace_school)::bigint)
ORDER BY c.id, u.full_name;

-- name: TeacherEarningsEntries :many
-- All positive earning movements for the teacher, newest first.
SELECT amount_minor, currency, created_at
FROM wallet_entries
WHERE user_id = $1 AND kind = 'earning' AND amount_minor > 0
ORDER BY created_at DESC, id DESC;
