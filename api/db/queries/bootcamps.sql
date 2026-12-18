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
SELECT s.id, s.bootcamp_id, b.title AS bootcamp_title, b.subject, s.position, s.title, s.short, s.detail, s.starts_at, s.minutes,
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

-- name: BootcampBySlug :one
-- A published bootcamp with its schedule (first start, its minutes, last end, sessions) and seats booked.
SELECT b.id, b.slug, b.title, b.subject, b.host_id, u.full_name AS host_name, b.certificate, b.price_minor, b.currency,
       (SELECT s.starts_at FROM bootcamp_sessions s WHERE s.bootcamp_id = b.id ORDER BY s.starts_at, s.id LIMIT 1)::timestamptz AS first_start,
       (SELECT s.minutes FROM bootcamp_sessions s WHERE s.bootcamp_id = b.id ORDER BY s.starts_at, s.id LIMIT 1)::int AS first_minutes,
       (SELECT max(s.starts_at + make_interval(mins => s.minutes)) FROM bootcamp_sessions s WHERE s.bootcamp_id = b.id)::timestamptz AS last_end,
       (SELECT count(*) FROM bootcamp_sessions s WHERE s.bootcamp_id = b.id)::int AS sessions,
       (SELECT count(*) FROM bootcamp_enrolments e WHERE e.bootcamp_id = b.id)::int AS booked
FROM bootcamps b
JOIN accounts_user u ON u.id = b.host_id
WHERE b.slug = $1 AND b.published
  AND EXISTS (SELECT 1 FROM bootcamp_sessions s WHERE s.bootcamp_id = b.id);

-- name: BootcampPage :one
SELECT badge, title_accent, sub, photo_asset, level_title, level_detail, was_minor, capacity, access,
       perks, features, about, about_points, for_who, syllabus
FROM bootcamp_pages WHERE bootcamp_id = $1;

-- name: BootcampHost :one
-- A bootcamp's teacher from their account and, when they have one, their storefront.
SELECT u.full_name, (u.verified_at IS NOT NULL)::boolean AS verified,
       COALESCE(s.handle, '')::text AS handle, COALESCE(s.title, '')::text AS title, s.avatar_asset,
       COALESCE(s.about[1], '')::text AS bio,
       COALESCE((SELECT array_agg(x->>'label') FROM jsonb_array_elements(s.badges) x WHERE x->>'label' <> ''), '{}')::text[] AS badges
FROM accounts_user u
LEFT JOIN teacher_storefronts s ON s.user_id = u.id AND s.published
WHERE u.id = $1;

-- name: MoreBootcamps :many
-- Other published bootcamps with a public page, still to come or under way, soonest first, with seats left
-- where there is a capacity.
SELECT b.id, b.slug, b.title, b.price_minor, b.currency, p.photo_asset,
       min(s.starts_at)::timestamptz AS first_start,
       max(s.starts_at + make_interval(mins => s.minutes))::timestamptz AS last_end,
       COALESCE(p.capacity - p.booked_before - (SELECT count(*) FROM bootcamp_enrolments e WHERE e.bootcamp_id = b.id), 0)::int AS seats_left,
       (p.capacity IS NOT NULL)::boolean AS has_capacity
FROM bootcamps b
JOIN bootcamp_sessions s ON s.bootcamp_id = b.id
JOIN bootcamp_pages p ON p.bootcamp_id = b.id
WHERE b.published AND b.id <> sqlc.arg(bootcamp)
GROUP BY b.id, p.bootcamp_id
HAVING max(s.starts_at + make_interval(mins => s.minutes)) > sqlc.arg(now)::timestamptz
ORDER BY first_start, b.id
LIMIT 4;

-- name: LockBootcampSeats :one
-- Locks the bootcamp for an enrolment and says how many seats it has (0: no limit) and how many are taken.
SELECT COALESCE(p.capacity, 0)::int AS capacity,
       (COALESCE(p.booked_before, 0) + (SELECT count(*) FROM bootcamp_enrolments e WHERE e.bootcamp_id = b.id))::int AS booked
FROM bootcamps b
LEFT JOIN bootcamp_pages p ON p.bootcamp_id = b.id
WHERE b.id = $1
FOR UPDATE OF b;
