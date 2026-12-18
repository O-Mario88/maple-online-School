-- A teacher's public storefront and authenticated storefront editor (internal/storefront).

-- name: StorefrontByHandle :one
-- A published storefront with the teacher's name and their tutoring offer, when they tutor.
SELECT s.user_id, s.handle, s.title, s.banner_asset, s.avatar_asset, s.intro_video_url, s.quotes, s.tags, s.about,
       s.highlights, s.badges, s.credentials, s.editor_config, u.full_name,
       t.subject AS tutor_subject, t.price_minor AS tutor_price_minor, t.currency AS tutor_currency,
       t.session_minutes AS tutor_minutes, COALESCE(t.available, false)::boolean AS tutor_available
FROM teacher_storefronts s
JOIN accounts_user u ON u.id = s.user_id AND u.is_active
LEFT JOIN tutor_profiles t ON t.user_id = s.user_id
WHERE s.handle = $1 AND s.published;

-- name: StorefrontByUser :one
-- The signed-in teacher's storefront (published or draft) with their account and tutoring profile.
SELECT s.user_id, s.handle, s.title, s.banner_asset, s.avatar_asset, s.intro_video_url, s.quotes, s.tags, s.about,
       s.highlights, s.badges, s.credentials, s.published, s.editor_config, s.updated_at, u.full_name,
       t.subject AS tutor_subject, t.price_minor AS tutor_price_minor, t.currency AS tutor_currency,
       t.session_minutes AS tutor_minutes, COALESCE(t.available, false)::boolean AS tutor_available
FROM teacher_storefronts s
JOIN accounts_user u ON u.id = s.user_id
LEFT JOIN tutor_profiles t ON t.user_id = s.user_id
WHERE s.user_id = $1;

-- name: StorefrontUserInfo :one
-- Fallback user & tutoring profile when a teacher opens the storefront editor before saving once.
SELECT u.id, u.full_name, u.email,
       t.subject AS tutor_subject, t.price_minor AS tutor_price_minor, t.currency AS tutor_currency,
       t.session_minutes AS tutor_minutes, COALESCE(t.available, false)::boolean AS tutor_available
FROM accounts_user u
LEFT JOIN tutor_profiles t ON t.user_id = u.id
WHERE u.id = $1;

-- name: HandleTakenByOther :one
SELECT EXISTS (
  SELECT 1 FROM teacher_storefronts WHERE handle = $1 AND user_id <> $2
);

-- name: UpsertTeacherStorefront :exec
INSERT INTO teacher_storefronts (
  user_id, handle, title, intro_video_url, tags, about, highlights, published, editor_config, updated_at
)
VALUES (
  sqlc.arg(user_id)::bigint,
  sqlc.arg(handle)::text,
  sqlc.arg(title)::text,
  sqlc.narg(intro_video_url)::text,
  sqlc.arg(tags)::text[],
  sqlc.arg(about)::text[],
  sqlc.arg(highlights)::text[],
  sqlc.arg(published)::boolean,
  sqlc.arg(editor_config)::jsonb,
  now()
)
ON CONFLICT (user_id) DO UPDATE SET
  handle = EXCLUDED.handle,
  title = EXCLUDED.title,
  intro_video_url = EXCLUDED.intro_video_url,
  tags = EXCLUDED.tags,
  about = EXCLUDED.about,
  highlights = EXCLUDED.highlights,
  published = EXCLUDED.published,
  editor_config = EXCLUDED.editor_config,
  updated_at = now();

-- name: UpsertTeacherTutorOffer :exec
INSERT INTO tutor_profiles (user_id, subject, price_minor, currency, session_minutes, meeting_link, available)
VALUES (
  sqlc.arg(user_id)::bigint,
  sqlc.arg(subject)::text,
  sqlc.arg(price_minor)::bigint,
  sqlc.arg(currency)::text,
  sqlc.arg(session_minutes)::int,
  sqlc.arg(meeting_link)::text,
  sqlc.arg(available)::boolean
)
ON CONFLICT (user_id) DO UPDATE SET
  subject = EXCLUDED.subject,
  price_minor = EXCLUDED.price_minor,
  session_minutes = EXCLUDED.session_minutes,
  available = EXCLUDED.available;

-- name: StorefrontFigures :one
-- The learners the teacher has taught (in their classes or tutoring) and their tutoring rating: what Maple counts
-- plus what it brings forward from before its records (teacher_brought_forward). Also the countries those learners
-- are from, the exam sittings and passes behind the pass rate, the subjects listed and the Maple Shorts published,
-- each with what is brought forward.
WITH bf AS (
  SELECT COALESCE(sum(amount) FILTER (WHERE measure = 'students'), 0)::bigint     AS students,
         COALESCE(sum(amount) FILTER (WHERE measure = 'reviews'), 0)::bigint      AS reviews,
         COALESCE(sum(amount) FILTER (WHERE measure = 'review_stars'), 0)::bigint AS stars,
         COALESCE(sum(amount) FILTER (WHERE measure = 'exam_sitters'), 0)::bigint AS sitters,
         COALESCE(sum(amount) FILTER (WHERE measure = 'exam_passes'), 0)::bigint  AS passes,
         COALESCE(sum(amount) FILTER (WHERE measure = 'countries'), 0)::bigint    AS countries,
         COALESCE(sum(amount) FILTER (WHERE measure = 'courses'), 0)::bigint      AS courses,
         COALESCE(sum(amount) FILTER (WHERE measure = 'shorts'), 0)::bigint       AS shorts
  FROM teacher_brought_forward WHERE teacher_id = sqlc.arg(teacher)::bigint AND period = 'all'
), counted AS (
  SELECT count(*)::bigint AS reviews, COALESCE(sum(r.rating), 0)::bigint AS stars
  FROM tutor_reviews r JOIN tutor_bookings b ON b.id = r.booking_id WHERE b.tutor_id = sqlc.arg(teacher)
), taught AS (
  SELECT e.student_id AS learner FROM classes_classenrollment e
  JOIN classes_class c ON c.id = e.enrolled_class_id
  WHERE c.teacher_id = sqlc.arg(teacher) AND e.status = 'active'
  UNION
  SELECT b.learner_id FROM tutor_bookings b WHERE b.tutor_id = sqlc.arg(teacher) AND b.status <> 'cancelled'
)
SELECT
  ((SELECT count(*) FROM taught) + bf.students)::bigint AS students,
  COALESCE(round((counted.stars + bf.stars)::numeric / NULLIF(counted.reviews + bf.reviews, 0), 1), 0)::float8 AS rating,
  (counted.reviews + bf.reviews)::bigint AS reviews,
  bf.sitters::bigint AS sitters,
  bf.passes::bigint AS passes,
  ((SELECT count(DISTINCT u.country_code) FROM taught x JOIN accounts_user u ON u.id = x.learner WHERE u.country_code <> '')
    + bf.countries)::bigint AS countries,
  ((SELECT count(*) FROM catalogue_items i WHERE i.teacher_id = sqlc.arg(teacher)::bigint AND i.published) + bf.courses)::bigint AS courses,
  ((SELECT count(*) FROM maple_shorts m WHERE m.teacher_user_id = sqlc.arg(teacher) AND m.status = 'published') + bf.shorts)::bigint AS shorts
FROM bf, counted;

-- name: StorefrontReviews :many
-- The teacher's latest tutoring reviews with words, with the learner's first name and initial.
SELECT r.rating, r.comment, r.created_at,
       (split_part(u.full_name, ' ', 1) || CASE WHEN split_part(u.full_name, ' ', 2) <> ''
          THEN ' ' || left(split_part(u.full_name, ' ', 2), 1) || '.' ELSE '' END)::text AS learner
FROM tutor_reviews r
JOIN tutor_bookings b ON b.id = r.booking_id
JOIN accounts_user u ON u.id = b.learner_id
WHERE b.tutor_id = $1 AND r.comment <> ''
ORDER BY r.created_at DESC
LIMIT 6;

-- name: StorefrontCourses :many
-- The teacher's published catalogue items, most popular first, each with the lessons its outline holds.
SELECT i.slug, i.kind, i.title, i.meta, i.photo_asset, i.price_ugx, i.was_ugx,
       COALESCE((SELECT sum((m->>'lesson_count')::int) FROM catalogue_course_pages p, jsonb_array_elements(p.outline) m
                 WHERE p.item_id = i.id AND m->>'lesson_count' ~ '^[0-9]+$'), 0)::int AS lessons
FROM catalogue_items i
WHERE i.teacher_id = $1 AND i.published
ORDER BY i.popularity DESC, i.id
LIMIT 12;
