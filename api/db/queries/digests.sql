-- A family's weekly digest link (migration 00092) and what the digest reads for its week.

-- name: DigestLinkByHash :one
-- The link a token opens, with whether the parent's link to the child is still approved.
SELECT d.id, d.parent_id, d.student_id, d.week_start, d.expires_at, su.full_name AS student_name,
       COALESCE(su.photo_key, '')::text AS student_photo_key,
       EXISTS (
           SELECT 1 FROM parent_portal_parentstudentlink l
           JOIN accounts_parentprofile pp ON pp.id = l.parent_profile_id
           JOIN accounts_studentprofile sp ON sp.id = l.student_profile_id
           WHERE pp.user_id = d.parent_id AND sp.user_id = d.student_id AND l.consent_status = 'approved'
       )::boolean AS approved
FROM digest_links d
JOIN accounts_user su ON su.id = d.student_id
WHERE d.token_hash = $1 AND su.is_active;

-- name: OpenDigest :exec
-- The family opened the digest: the first time is kept, for how many digests are read.
UPDATE digest_links SET opened_at = now() WHERE id = $1 AND opened_at IS NULL;

-- name: AddDigestLink :one
INSERT INTO digest_links (token_hash, parent_id, student_id, week_start, expires_at)
VALUES ($1, $2, $3, $4, $5)
RETURNING id;

-- name: DigestAttendance :many
-- The child's register marks from the week's Monday to its Friday.
SELECT record_date, status
FROM attendance_dailyregister
WHERE student_id = sqlc.arg(student_id) AND record_date BETWEEN sqlc.arg(from_date)::date AND sqlc.arg(to_date)::date
ORDER BY record_date, id;

-- name: DigestInvoice :one
-- The child's newest invoice that wasn't voided, with what was paid and credited on it.
SELECT i.number, i.currency, i.total_minor, i.status, COALESCE(t.name, '')::text AS term_name,
       COALESCE((SELECT sum(p.amount_minor) FROM fin_payments p WHERE p.invoice_id = i.id AND p.status = 'successful'), 0)::bigint AS paid_minor,
       (COALESCE((SELECT sum(a.amount_minor) FROM fin_bursary_awards a WHERE a.invoice_id = i.id AND a.reversed_at IS NULL), 0)
         + COALESCE((SELECT sum(d.amount_minor) FROM fin_fee_adjustments d WHERE d.invoice_id = i.id AND d.reversed_at IS NULL), 0))::bigint AS credited_minor
FROM fin_invoices i
LEFT JOIN scheduling_academicterm t ON t.id = i.term_id
WHERE i.student_id = $1 AND i.status <> 'void'
ORDER BY i.created_at DESC, i.id DESC
LIMIT 1;

-- name: DigestVoiceNote :one
-- The newest voice note a teacher of the child left their family for the week, with who left it and what they teach
-- the child (their first class with the child, by name).
SELECT v.media_id, v.duration_ms, v.transcript, v.teacher_id, t.full_name AS teacher_name,
       COALESCE((SELECT c.title FROM classes_class c
                 JOIN classes_classenrollment e ON e.enrolled_class_id = c.id
                 WHERE c.teacher_id = v.teacher_id AND e.student_id = v.learner_id AND e.status = 'active'
                 ORDER BY c.title, c.id LIMIT 1), '')::text AS teaches,
       COALESCE((SELECT l.name FROM classes_class c
                 JOIN classes_classenrollment e ON e.enrolled_class_id = c.id
                 JOIN curriculum_classlevel l ON l.id = c.class_level_id
                 WHERE c.teacher_id = v.teacher_id AND e.student_id = v.learner_id AND e.status = 'active'
                 ORDER BY c.title, c.id LIMIT 1), '')::text AS level_name
FROM digest_voice_notes v
JOIN accounts_user t ON t.id = v.teacher_id
WHERE v.learner_id = sqlc.arg(learner_id) AND v.week_start = sqlc.arg(week_start)::date
ORDER BY v.created_at DESC, v.id DESC
LIMIT 1;

-- name: DigestClassPhotos :many
-- The newest photos teachers posted of the child's classes in the week, newest first. One that may show a learner whose
-- parent doesn't allow photos is left out, the day they say so as well.
SELECT p.media_id, p.caption
FROM class_photos p
JOIN classes_classenrollment e ON e.enrolled_class_id = p.class_id AND e.student_id = sqlc.arg(learner_id) AND e.status = 'active'
WHERE p.taken_on BETWEEN sqlc.arg(from_date)::date AND sqlc.arg(to_date)::date
  AND NOT EXISTS (SELECT 1 FROM classes_classenrollment m WHERE m.enrolled_class_id = p.class_id AND m.status = 'active'
                  AND m.student_id <> ALL (p.not_shown) AND NOT learner_photos_allowed(m.student_id))
ORDER BY p.taken_on DESC, p.id DESC
LIMIT sqlc.arg(max_photos);

-- name: DigestCompetencies :many
-- The learning outcomes the child's teachers last assessed at Demonstrating, newest first: what the Skill Tree
-- counts as a key skill mastered.
WITH latest AS (
    SELECT DISTINCT ON (ev.competency_id) ev.competency_id, ev.level, ev.recorded_at
    FROM competency_evidence ev
    WHERE ev.learner_id = sqlc.arg(learner_id) AND ev.superseded_at IS NULL
    ORDER BY ev.competency_id, ev.recorded_at DESC, ev.id DESC
)
SELECT tc.id, tc.description, t.name AS topic_name, COALESCE(s.name, '')::text AS subject_name, latest.recorded_at
FROM latest
JOIN curriculum_topiccompetency tc ON tc.id = latest.competency_id
JOIN curriculum_topic t ON t.id = tc.topic_id
LEFT JOIN curriculum_subject s ON s.id = t.subject_id
WHERE latest.level = 'demonstrating'
ORDER BY latest.recorded_at DESC, tc.id;

-- name: DigestSubjectMarks :many
-- The child's mark in each subject for their newest term with marks, as their report card and Fees page read it.
SELECT s.name, g.total_score::float8 AS score
FROM grading_subjectgrade g
JOIN classes_class c ON c.id = g.assigned_class_id
LEFT JOIN institutions_institutionsubject i ON i.id = c.institution_subject_id
JOIN curriculum_subject s ON s.id = COALESCE(g.subject_id, i.subject_id)
WHERE g.student_id = sqlc.arg(learner_id) AND g.total_score IS NOT NULL
  AND g.term_id = (SELECT max(x.term_id) FROM grading_subjectgrade x WHERE x.student_id = sqlc.arg(learner_id))
ORDER BY s.name;

-- name: TeacherTeachesLearner :one
-- Whether the teacher teaches the learner in a class they are active in.
SELECT EXISTS (
    SELECT 1 FROM classes_class c
    JOIN classes_classenrollment e ON e.enrolled_class_id = c.id
    WHERE c.teacher_id = sqlc.arg(teacher_id) AND e.student_id = sqlc.arg(learner_id) AND e.status = 'active'
)::boolean;

-- name: SaveDigestVoiceNote :one
-- A teacher's voice note to the learner's family for the week; a second one that week replaces the first.
INSERT INTO digest_voice_notes (teacher_id, learner_id, week_start, media_id, duration_ms, transcript)
VALUES ($1, $2, $3, $4, $5, $6)
ON CONFLICT (teacher_id, learner_id, week_start) DO UPDATE
SET media_id = EXCLUDED.media_id, duration_ms = EXCLUDED.duration_ms, transcript = EXCLUDED.transcript, created_at = now()
RETURNING id;

-- name: TeacherOwnsClass :one
SELECT EXISTS (SELECT 1 FROM classes_class WHERE id = sqlc.arg(class_id) AND teacher_id = sqlc.arg(teacher_id))::boolean;

-- name: AddClassPhoto :one
INSERT INTO class_photos (class_id, teacher_id, media_id, caption, taken_on, not_shown)
VALUES ($1, $2, $3, $4, $5, $6)
RETURNING id, created_at;

-- name: ClassPhotosNotAllowed :many
-- The class's learners whose parent doesn't allow photos of them.
SELECT DISTINCT u.id, u.full_name FROM classes_classenrollment e JOIN accounts_user u ON u.id = e.student_id
WHERE e.enrolled_class_id = $1 AND e.status = 'active' AND NOT learner_photos_allowed(e.student_id)
ORDER BY u.full_name, u.id;

-- name: ListClassPhotos :many
-- A class's photos, newest first, for its teacher.
SELECT id, media_id, caption, taken_on
FROM class_photos
WHERE class_id = $1
ORDER BY taken_on DESC, id DESC
LIMIT 50;

-- name: DeleteClassPhoto :execrows
DELETE FROM class_photos WHERE id = sqlc.arg(id) AND class_id = sqlc.arg(class_id) AND teacher_id = sqlc.arg(teacher_id);
