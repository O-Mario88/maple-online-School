-- A teacher's public storefront (internal/storefront).

-- name: StorefrontByHandle :one
-- A published storefront with the teacher's name and their tutoring offer, when they tutor.
SELECT s.user_id, s.handle, s.title, s.banner_asset, s.avatar_asset, s.intro_video_url, s.quotes, s.tags, s.about,
       s.highlights, s.badges, s.credentials, u.full_name,
       t.subject AS tutor_subject, t.price_minor AS tutor_price_minor, t.currency AS tutor_currency,
       t.session_minutes AS tutor_minutes, COALESCE(t.available, false)::boolean AS tutor_available
FROM teacher_storefronts s
JOIN accounts_user u ON u.id = s.user_id AND u.is_active
LEFT JOIN tutor_profiles t ON t.user_id = s.user_id
WHERE s.handle = $1 AND s.published;

-- name: StorefrontFigures :one
-- Counted: the learners the teacher has taught (in their classes or tutoring), and their tutoring rating.
SELECT
  (SELECT count(DISTINCT x.learner) FROM (
     SELECT e.student_id AS learner FROM classes_classenrollment e
     JOIN classes_class c ON c.id = e.enrolled_class_id
     WHERE c.teacher_id = sqlc.arg(teacher) AND e.status = 'active'
     UNION
     SELECT b.learner_id FROM tutor_bookings b WHERE b.tutor_id = sqlc.arg(teacher) AND b.status <> 'cancelled'
   ) x)::bigint AS students,
  COALESCE((SELECT round(avg(r.rating), 1) FROM tutor_reviews r JOIN tutor_bookings b ON b.id = r.booking_id WHERE b.tutor_id = sqlc.arg(teacher)), 0)::float8 AS rating,
  (SELECT count(*) FROM tutor_reviews r JOIN tutor_bookings b ON b.id = r.booking_id WHERE b.tutor_id = sqlc.arg(teacher))::bigint AS reviews;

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
-- The teacher's published catalogue items, most popular first.
SELECT i.slug, i.kind, i.title, i.meta, i.photo_asset, i.price_ugx, i.was_ugx
FROM catalogue_items i
WHERE i.teacher_id = $1 AND i.published
ORDER BY i.popularity DESC, i.id
LIMIT 12;
