-- Learners' reminders for what's on their schedule (migration 00017).

-- name: LiveSessionForReminder :one
-- A school live class the learner is enrolled in.
SELECT l.title, s.scheduled_start::timestamptz AS starts_at
FROM live_sessions_livesession s
JOIN lessons_lesson l ON l.id = s.lesson_id
JOIN classes_classenrollment e ON e.enrolled_class_id = l.parent_class_id AND e.student_id = $2 AND e.status = 'active'
WHERE s.id = $1 AND s.status <> 'cancelled' AND l.access_mode <> 'draft' AND s.scheduled_start IS NOT NULL;

-- name: CampSessionForReminder :one
-- A session of a bootcamp the learner is in.
SELECT (b.title || ': ' || s.title)::text AS title, s.starts_at
FROM bootcamp_sessions s
JOIN bootcamps b ON b.id = s.bootcamp_id
JOIN bootcamp_enrolments e ON e.bootcamp_id = b.id AND e.learner_id = $2
WHERE s.id = $1;

-- name: OpenClassForReminder :one
SELECT title, starts_at FROM open_classes WHERE id = $1 AND published;

-- name: AddReminder :exec
-- One per person and item, so a second tap changes nothing.
INSERT INTO learner_reminders (user_id, item, title, starts_at, send_at)
VALUES ($1, $2, $3, $4, $5)
ON CONFLICT (user_id, item) DO NOTHING;

-- name: RemoveReminder :exec
DELETE FROM learner_reminders WHERE user_id = $1 AND item = $2 AND sent_at IS NULL;

-- name: MyReminders :many
-- The person's reminders for what hasn't started yet.
SELECT item, title, starts_at, send_at, sent_at FROM learner_reminders
WHERE user_id = $1 AND starts_at > $2
ORDER BY starts_at, id
LIMIT 200;

-- name: ClaimDueReminders :many
-- Reminders due by now and not sent, marked sent in the same step so two senders never both send one.
UPDATE learner_reminders r SET sent_at = sqlc.arg(now)::timestamptz
WHERE r.id IN (
  SELECT id FROM learner_reminders
  WHERE sent_at IS NULL AND send_at <= sqlc.arg(now)::timestamptz
  ORDER BY send_at, id
  LIMIT sqlc.arg(batch)::int
  FOR UPDATE SKIP LOCKED)
RETURNING r.id, r.user_id, r.item, r.title, r.starts_at;
