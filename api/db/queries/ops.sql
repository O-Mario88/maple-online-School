-- The operational layer (internal/ops, migration 00031). Students never reach any of this.

-- name: OpsSchools :many
-- The schools to sweep: every school with an active learner.
SELECT DISTINCT m.institution_id
FROM institutions_institutionmembership m
WHERE m.role = 'student' AND m.status = 'active'
ORDER BY m.institution_id;

-- name: RiskMetrics :many
-- What each active learner at a school has done recently, as of sqlc.arg(as_of): graded work set by the
-- school's staff in the last 14 days and in the four weeks before, the daily register over 14 days, work
-- set for their classes and due in the last 28 days (missing or late), and their latest topic-tagged marks,
-- newest first. Marks are percentages.
WITH learners AS (
    SELECT m.user_id AS student_id, u.full_name
    FROM institutions_institutionmembership m
    JOIN accounts_user u ON u.id = m.user_id AND u.is_active
    WHERE m.institution_id = sqlc.arg(school) AND m.role = 'student' AND m.status = 'active'
), graded AS (
    SELECT s.student_id, gr.graded_at, a.topic_id, (gr.score / a.max_score * 100)::float8 AS pct
    FROM grading_graderecord gr
    JOIN assessments_submission s ON s.id = gr.submission_id
    JOIN assessments_assessment a ON a.id = s.assessment_id AND a.max_score > 0
    JOIN institutions_institutionmembership cm ON cm.user_id = a.created_by_id AND cm.institution_id = sqlc.arg(school) AND cm.status = 'active'
    WHERE gr.graded_at > sqlc.arg(as_of)::timestamptz - interval '42 days' AND gr.graded_at <= sqlc.arg(as_of)::timestamptz
), due AS (
    -- Work set for a class the learner is in, directly or through one of its class spaces. A learner who joined after
    -- the due day missed nothing.
    SELECT DISTINCT l.student_id, a.id AS assessment_id, a.due_at,
           (SELECT min(s.submitted_at) FROM assessments_submission s
            WHERE s.assessment_id = a.id AND s.student_id = l.student_id AND s.status IN ('submitted', 'graded', 'returned')) AS submitted_at,
           EXISTS (SELECT 1 FROM assessments_submission s
                   WHERE s.assessment_id = a.id AND s.student_id = l.student_id AND s.status IN ('submitted', 'graded', 'returned')) AS done
    FROM learners l
    JOIN classes_classenrollment e ON e.student_id = l.student_id AND e.status = 'active'
    JOIN classes_class c ON c.id = e.enrolled_class_id AND c.institution_id = sqlc.arg(school)
    JOIN assessments_assessment a ON EXISTS (SELECT 1 FROM assessment_classes t LEFT JOIN teacher_class_spaces sp ON sp.id = t.space_id
                                             WHERE t.assessment_id = a.id AND COALESCE(t.class_id, sp.class_id) = c.id)
    WHERE a.is_published AND a.due_at > sqlc.arg(as_of)::timestamptz - interval '28 days' AND a.due_at <= sqlc.arg(as_of)::timestamptz
      AND (a.due_at >= e.enrolled_at OR EXISTS (SELECT 1 FROM assessments_submission s WHERE s.assessment_id = a.id AND s.student_id = l.student_id))
), register AS (
    SELECT r.student_id, r.status
    FROM attendance_dailyregister r
    WHERE r.institution_id = sqlc.arg(school)
      AND r.record_date > (sqlc.arg(as_of)::timestamptz - interval '14 days')::date AND r.record_date <= sqlc.arg(as_of)::timestamptz::date
)
SELECT l.student_id, l.full_name AS student_name,
       COALESCE((SELECT avg(pct) FROM graded x WHERE x.student_id = l.student_id AND x.graded_at > sqlc.arg(as_of)::timestamptz - interval '14 days'), 0)::float8 AS recent_avg,
       (SELECT count(*) FROM graded x WHERE x.student_id = l.student_id AND x.graded_at > sqlc.arg(as_of)::timestamptz - interval '14 days')::bigint AS recent_n,
       COALESCE((SELECT avg(pct) FROM graded x WHERE x.student_id = l.student_id AND x.graded_at <= sqlc.arg(as_of)::timestamptz - interval '14 days'), 0)::float8 AS baseline_avg,
       (SELECT count(*) FROM graded x WHERE x.student_id = l.student_id AND x.graded_at <= sqlc.arg(as_of)::timestamptz - interval '14 days')::bigint AS baseline_n,
       (SELECT count(*) FROM register r WHERE r.student_id = l.student_id)::bigint AS register_days,
       (SELECT count(*) FROM register r WHERE r.student_id = l.student_id AND r.status = 'absent')::bigint AS absent_days,
       (SELECT count(*) FROM register r WHERE r.student_id = l.student_id AND r.status = 'late')::bigint AS late_days,
       (SELECT count(*) FROM due d WHERE d.student_id = l.student_id)::bigint AS due_count,
       (SELECT count(*) FROM due d WHERE d.student_id = l.student_id AND NOT d.done)::bigint AS missing_count,
       (SELECT count(*) FROM due d WHERE d.student_id = l.student_id AND d.done AND d.submitted_at > d.due_at)::bigint AS late_count,
       COALESCE((SELECT array_agg(t.pct ORDER BY t.graded_at DESC) FROM (
           SELECT x.pct, x.graded_at FROM graded x WHERE x.student_id = l.student_id AND x.topic_id IS NOT NULL
           ORDER BY x.graded_at DESC LIMIT 10) t), '{}')::float8[] AS topic_pcts
FROM learners l
ORDER BY l.student_id;

-- name: UpsertRiskSnapshot :one
-- Stores a learner's latest score. A rise to a worse tier reopens the snapshot; the previous tier comes
-- back so the caller can tell people about a rise to high or critical.
WITH prev AS (
    SELECT risk_tier FROM ops.student_risk_snapshots WHERE tenant_id = sqlc.arg(tenant_id) AND student_id = sqlc.arg(student_id)
)
INSERT INTO ops.student_risk_snapshots AS r (tenant_id, student_id, risk_score, risk_tier, drivers_json, computed_at)
VALUES (sqlc.arg(tenant_id), sqlc.arg(student_id), sqlc.arg(risk_score), sqlc.arg(risk_tier), sqlc.arg(drivers_json), sqlc.arg(computed_at))
ON CONFLICT (tenant_id, student_id) DO UPDATE SET
    risk_score = EXCLUDED.risk_score, risk_tier = EXCLUDED.risk_tier, drivers_json = EXCLUDED.drivers_json,
    computed_at = EXCLUDED.computed_at,
    status = CASE WHEN array_position(ARRAY['low', 'watch', 'high', 'critical'], EXCLUDED.risk_tier)
                     > array_position(ARRAY['low', 'watch', 'high', 'critical'], r.risk_tier) THEN 'open' ELSE r.status END,
    status_by = CASE WHEN array_position(ARRAY['low', 'watch', 'high', 'critical'], EXCLUDED.risk_tier)
                        > array_position(ARRAY['low', 'watch', 'high', 'critical'], r.risk_tier) THEN NULL ELSE r.status_by END
RETURNING r.id, COALESCE((SELECT risk_tier FROM prev), '')::text AS previous_tier;

-- name: RiskAlertRecipients :many
-- Who hears that a learner rose to high or critical risk: their class teachers at the school and its leaders.
SELECT DISTINCT c.teacher_id AS user_id
FROM classes_classenrollment e
JOIN classes_class c ON c.id = e.enrolled_class_id AND c.institution_id = sqlc.arg(school)
WHERE e.student_id = sqlc.arg(student) AND e.status = 'active'
UNION
SELECT m.user_id
FROM institutions_institutionmembership m
WHERE m.institution_id = sqlc.arg(school) AND m.status = 'active' AND m.role = ANY(sqlc.arg(leader_roles)::text[]);

-- name: RiskSnapshotsFor :many
-- The snapshots a person may see, worst first: every learner at the schools they lead, the learners in
-- their own classes, and a parent's own children the school has confirmed, while still learners there.
-- Resolved ones and those below sqlc.arg(min_tier) are left out.
SELECT r.id, r.tenant_id, i.name AS school_name, r.student_id, u.full_name AS student_name,
       r.risk_score, r.risk_tier, r.drivers_json, r.status, r.computed_at
FROM ops.student_risk_snapshots r
JOIN accounts_user u ON u.id = r.student_id
JOIN institutions_institution i ON i.id = r.tenant_id
WHERE (r.tenant_id = ANY(sqlc.arg(led_schools)::bigint[])
       OR EXISTS (SELECT 1 FROM classes_classenrollment e
                  JOIN classes_class c ON c.id = e.enrolled_class_id
                  WHERE e.student_id = r.student_id AND e.status = 'active'
                    AND c.teacher_id = sqlc.arg(viewer) AND c.institution_id = r.tenant_id)
       OR EXISTS (SELECT 1 FROM parent_portal_parentstudentlink l
                  JOIN accounts_parentprofile pp ON pp.id = l.parent_profile_id AND pp.user_id = sqlc.arg(viewer)
                  JOIN accounts_studentprofile sp ON sp.id = l.student_profile_id AND sp.user_id = r.student_id
                  WHERE l.consent_status = 'approved'))
  AND r.status <> 'resolved'
  AND EXISTS (SELECT 1 FROM institutions_institutionmembership m
              WHERE m.user_id = r.student_id AND m.institution_id = r.tenant_id AND m.role = 'student' AND m.status = 'active')
  AND array_position(ARRAY['low', 'watch', 'high', 'critical'], r.risk_tier)
      >= array_position(ARRAY['low', 'watch', 'high', 'critical'], sqlc.arg(min_tier)::text)
ORDER BY r.risk_score DESC, r.id
LIMIT 200;

-- name: SetRiskStatus :execrows
-- Acknowledge or resolve a snapshot the person may see.
UPDATE ops.student_risk_snapshots r
SET status = sqlc.arg(status), status_by = sqlc.arg(viewer), status_at = now()
WHERE r.id = sqlc.arg(id)
  AND (r.tenant_id = ANY(sqlc.arg(led_schools)::bigint[])
       OR EXISTS (SELECT 1 FROM classes_classenrollment e
                  JOIN classes_class c ON c.id = e.enrolled_class_id
                  WHERE e.student_id = r.student_id AND e.status = 'active'
                    AND c.teacher_id = sqlc.arg(viewer) AND c.institution_id = r.tenant_id));

-- ---- Module B: recommendations from risk ----------------------------------------

-- name: WeakTopics :many
-- A learner's weakest topics at a school over the last 90 days: topics whose marked tests average below
-- the pass mark, weakest first.
SELECT t.id AS topic_id, t.name AS topic_name, t.subject_id, sj.name AS subject_name, t.class_level_id,
       avg(gr.score / a.max_score * 100)::float8 AS avg_pct, count(*)::bigint AS tests
FROM grading_graderecord gr
JOIN assessments_submission s ON s.id = gr.submission_id AND s.student_id = sqlc.arg(student)
JOIN assessments_assessment a ON a.id = s.assessment_id AND a.max_score > 0
JOIN institutions_institutionmembership cm ON cm.user_id = a.created_by_id AND cm.institution_id = sqlc.arg(school) AND cm.status = 'active'
JOIN curriculum_topic t ON t.id = a.topic_id
JOIN curriculum_subject sj ON sj.id = t.subject_id
WHERE gr.graded_at > sqlc.arg(as_of)::timestamptz - interval '90 days' AND gr.graded_at <= sqlc.arg(as_of)::timestamptz
GROUP BY t.id, t.name, t.subject_id, sj.name, t.class_level_id
HAVING avg(gr.score / a.max_score * 100) < sqlc.arg(pass_mark)::float8
ORDER BY avg(gr.score / a.max_score * 100), t.id
LIMIT 3;

-- name: RemedialItems :many
-- Vetted library items for a topic, visible to the school: published, approved by moderation, not archived, never a
-- teacher's guide,
-- for everyone or for this school. Items on the topic itself come first, then the subject at that level.
SELECT i.id, i.title, i.content_type
FROM resources_contentitem i
WHERE i.publication_status = 'published' AND i.moderation_status = 'approved' AND i.archived_at IS NULL
  AND i.content_type <> 'teacher_guide'
  AND (i.visibility_scope = 'global' OR (i.visibility_scope = 'institution' AND i.owner_institution_id = sqlc.arg(school)))
  AND (i.topic_id = sqlc.arg(topic) OR (i.subject_id = sqlc.arg(subject) AND i.class_level_id = sqlc.arg(class_level)))
ORDER BY (i.topic_id = sqlc.arg(topic)) DESC, i.is_featured DESC, i.published_at DESC NULLS LAST, i.id
LIMIT 3;

-- name: SubjectTutors :many
-- Verified tutors taking bookings in a subject, best reviewed first, then most reviewed, then cheapest.
SELECT p.user_id, u.full_name, p.subject, p.price_minor, p.currency, p.session_minutes,
       COALESCE(round(avg(r.rating), 1), 0)::float8 AS rating, count(r.booking_id)::bigint AS reviews
FROM tutor_profiles p
JOIN accounts_user u ON u.id = p.user_id AND u.is_active AND u.verified_at IS NOT NULL
LEFT JOIN tutor_bookings b ON b.tutor_id = p.user_id
LEFT JOIN tutor_reviews r ON r.booking_id = b.id
WHERE p.available AND lower(p.subject) = lower(sqlc.arg(subject)::text)
GROUP BY p.user_id, u.full_name, p.subject, p.price_minor, p.currency, p.session_minutes
ORDER BY COALESCE(avg(r.rating), 0) DESC, count(r.booking_id) DESC, p.price_minor, p.user_id
LIMIT 3;

-- name: ApprovedParents :many
-- The parents a school has confirmed for a learner.
SELECT DISTINCT pp.user_id
FROM parent_portal_parentstudentlink l
JOIN accounts_parentprofile pp ON pp.id = l.parent_profile_id
JOIN accounts_studentprofile sp ON sp.id = l.student_profile_id
WHERE sp.user_id = $1 AND l.consent_status = 'approved'
ORDER BY pp.user_id;

-- name: ClassTeachers :many
-- A learner's class teachers at a school.
SELECT DISTINCT c.teacher_id
FROM classes_classenrollment e
JOIN classes_class c ON c.id = e.enrolled_class_id AND c.institution_id = sqlc.arg(school)
WHERE e.student_id = sqlc.arg(student) AND e.status = 'active'
ORDER BY c.teacher_id;

-- name: AddRecommendation :execrows
-- A suggestion for a person, unless they have already been offered the same one.
INSERT INTO ops.recommendations (tenant_id, target_role, target_user_id, rec_type, payload_json, student_id, dedupe_key)
VALUES (sqlc.arg(tenant_id), sqlc.arg(target_role), sqlc.arg(target_user_id), sqlc.arg(rec_type), sqlc.arg(payload_json),
        sqlc.arg(student_id), sqlc.arg(dedupe_key))
ON CONFLICT (target_user_id, dedupe_key) DO NOTHING;

-- name: RecommendationsFor :many
-- A person's own suggestions with the learner's current risk, newest first.
SELECT r.id, r.tenant_id, i.name AS school_name, r.rec_type, r.payload_json, r.status, r.created_at,
       COALESCE(r.student_id, 0)::bigint AS student_id, COALESCE(u.full_name, '')::text AS student_name,
       COALESCE(k.risk_score, 0)::smallint AS risk_score, COALESCE(k.risk_tier, '')::text AS risk_tier
FROM ops.recommendations r
JOIN institutions_institution i ON i.id = r.tenant_id
LEFT JOIN accounts_user u ON u.id = r.student_id
LEFT JOIN ops.student_risk_snapshots k ON k.tenant_id = r.tenant_id AND k.student_id = r.student_id
WHERE r.target_user_id = sqlc.arg(viewer) AND r.status = sqlc.arg(status)
ORDER BY r.created_at DESC, r.id DESC
LIMIT 100;

-- name: DecideRecommendation :execrows
-- Accept or dismiss one of the person's own pending suggestions, with what accepting did.
UPDATE ops.recommendations SET status = sqlc.arg(status), decided_at = now(), outcome_json = sqlc.narg(outcome)
WHERE id = sqlc.arg(id) AND target_user_id = sqlc.arg(viewer) AND status = 'pending';

-- name: PendingRecommendation :one
-- One of the person's own pending suggestions, locked while they act on it.
SELECT id, tenant_id, rec_type, payload_json, COALESCE(student_id, 0)::bigint AS student_id
FROM ops.recommendations
WHERE id = sqlc.arg(id) AND target_user_id = sqlc.arg(viewer) AND status = 'pending'
FOR UPDATE;

-- name: TeacherClassWith :one
-- A class the teacher teaches the learner in at the school (the class a remedial set is assigned through).
SELECT c.id
FROM classes_class c
JOIN classes_classenrollment e ON e.enrolled_class_id = c.id AND e.student_id = sqlc.arg(student) AND e.status = 'active'
WHERE c.teacher_id = sqlc.arg(teacher) AND c.institution_id = sqlc.arg(school)
ORDER BY c.id
LIMIT 1;

-- name: AssignStudyItem :one
-- A teacher assigns one library item to one learner (their assigned reading), recommended, with a note.
-- The learner's library keeps one assignment per item: setting it again reactivates it but never takes the
-- attribution away from the teacher who set it first (each teacher's own note is in
-- study_assignment_attributions).
INSERT INTO resources_contentassignment (
    id, assigned_by_type, assignment_type, priority, note, due_date, is_active, created_at, updated_at,
    assigned_by_id, content_item_id, student_id, target_class_id)
VALUES (gen_random_uuid(), 'teacher', 'recommended', 'medium', sqlc.arg(note), NULL, true, now(), now(),
        sqlc.arg(teacher), sqlc.arg(item_id), sqlc.arg(student), sqlc.arg(class_id))
ON CONFLICT (content_item_id, student_id, assigned_by_type) DO UPDATE SET
    is_active = true, updated_at = now(),
    note = CASE WHEN resources_contentassignment.assigned_by_id IS NOT DISTINCT FROM EXCLUDED.assigned_by_id
                THEN EXCLUDED.note ELSE resources_contentassignment.note END,
    target_class_id = COALESCE(resources_contentassignment.target_class_id, EXCLUDED.target_class_id),
    assigned_by_id = COALESCE(resources_contentassignment.assigned_by_id, EXCLUDED.assigned_by_id)
RETURNING id;

-- name: RecordStudyAttribution :exec
-- One teacher's own part in an assignment: their note and the class they set it through.
INSERT INTO study_assignment_attributions (assignment_id, teacher_id, class_id, note)
VALUES (sqlc.arg(assignment_id), sqlc.arg(teacher), sqlc.narg(class_id), sqlc.arg(note))
ON CONFLICT (assignment_id, teacher_id) DO UPDATE SET
    class_id = EXCLUDED.class_id, note = EXCLUDED.note, updated_at = now();
