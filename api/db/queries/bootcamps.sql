-- Bootcamps: Maple courses of live sessions (migration 00016).

-- name: CreateBootcamp :one
INSERT INTO bootcamps (slug, title, subject, host_id, certificate, price_minor, currency)
VALUES ($1, $2, $3, $4, $5, $6, $7)
RETURNING id;

-- name: AddBootcampSession :one
INSERT INTO bootcamp_sessions (bootcamp_id, position, title, short, starts_at, minutes, meeting_link, replay_url)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
RETURNING id;

-- name: Bootcamps :many
-- Published bootcamps with their schedule: first start, last end, sessions in all and held by now;
-- with the learner's enrolment. mine limits it to the learner's own.
SELECT b.id, b.slug, b.title, b.subject, u.full_name AS host_name, b.certificate, b.price_minor, b.currency,
       min(s.starts_at)::timestamptz AS first_start,
       max(s.starts_at + make_interval(mins => s.minutes))::timestamptz AS last_end,
       count(s.id)::int AS total,
       count(s.id) FILTER (WHERE s.starts_at + make_interval(mins => s.minutes) <= sqlc.arg(now)::timestamptz)::int AS done,
       EXISTS (SELECT 1 FROM bootcamp_enrolments e WHERE e.bootcamp_id = b.id AND e.learner_id = sqlc.arg(learner)) AS enrolled
FROM bootcamps b
JOIN accounts_user u ON u.id = b.host_id
JOIN bootcamp_sessions s ON s.bootcamp_id = b.id
WHERE b.published
  AND (NOT sqlc.arg(mine)::boolean OR EXISTS (SELECT 1 FROM bootcamp_enrolments e WHERE e.bootcamp_id = b.id AND e.learner_id = sqlc.arg(learner)))
GROUP BY b.id, u.full_name
ORDER BY first_start, b.id
LIMIT 50;

-- name: GetBootcampForEnrol :one
SELECT id, title, price_minor, currency, host_id FROM bootcamps WHERE id = $1 AND published;

-- name: IsEnrolled :one
SELECT EXISTS (SELECT 1 FROM bootcamp_enrolments WHERE bootcamp_id = $1 AND learner_id = $2);

-- name: Enrol :exec
INSERT INTO bootcamp_enrolments (bootcamp_id, learner_id) VALUES ($1, $2) ON CONFLICT DO NOTHING;

-- name: MyBootcampSessions :many
-- The sessions of the learner's bootcamps between two instants, with whether they joined.
SELECT s.id, s.bootcamp_id, b.title AS bootcamp_title, b.subject, s.position, s.title, s.short, s.starts_at, s.minutes,
       u.full_name AS host_name, s.replay_url,
       EXISTS (SELECT 1 FROM bootcamp_attendance a WHERE a.session_id = s.id AND a.learner_id = sqlc.arg(learner)) AS attended
FROM bootcamp_sessions s
JOIN bootcamps b ON b.id = s.bootcamp_id
JOIN bootcamp_enrolments e ON e.bootcamp_id = b.id AND e.learner_id = sqlc.arg(learner)
JOIN accounts_user u ON u.id = b.host_id
WHERE s.starts_at >= sqlc.arg(from_at)::timestamptz AND s.starts_at < sqlc.arg(to_at)::timestamptz
ORDER BY s.starts_at, s.id;

-- name: SessionForJoin :one
-- A session of a bootcamp the learner is enrolled in.
SELECT s.id, s.starts_at, s.minutes, s.meeting_link, s.replay_url
FROM bootcamp_sessions s
JOIN bootcamp_enrolments e ON e.bootcamp_id = s.bootcamp_id AND e.learner_id = $2
WHERE s.id = $1;

-- name: MarkAttended :exec
INSERT INTO bootcamp_attendance (session_id, learner_id) VALUES ($1, $2) ON CONFLICT DO NOTHING;
