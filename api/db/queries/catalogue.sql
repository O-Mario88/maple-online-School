-- The public catalogue Explore lists (internal/catalogue).

-- name: CatalogueItems :many
-- Published items, most popular first, with their rating and review count counted from reviews, whether each has a
-- course page to open, and the curriculum it is tied to (migration 00288; empty for none). With a curriculum, only
-- its items and those for any curriculum; 0 leaves only the latter.
SELECT i.id, i.slug, i.kind, i.title, i.board, i.country, i.level, i.subject, i.teacher_name,
       i.teacher_photo_asset, i.photo_asset, i.meta, i.tint, i.price_ugx, i.was_ugx, i.popularity,
       COALESCE(round(avg(r.rating), 1), 0)::float8 AS rating,
       count(r.rating)::bigint AS reviews,
       EXISTS (SELECT 1 FROM catalogue_course_pages p WHERE p.item_id = i.id) AS has_page,
       COALESCE(NULLIF(t.display_name, ''), t.name, '')::text AS curriculum
FROM catalogue_items i
LEFT JOIN catalogue_reviews r ON r.item_id = i.id
LEFT JOIN curriculum_curriculumtrack t ON t.id = i.curriculum_id
WHERE i.published AND i.listing <> 'learners'
  AND (sqlc.narg(curriculum_id)::bigint IS NULL OR i.curriculum_id = sqlc.narg(curriculum_id) OR i.curriculum_neutral)
GROUP BY i.id, t.id
ORDER BY i.popularity DESC, i.id
LIMIT 500;

-- name: LearnerCatalogueItems :many
-- The items a signed-in learner's Explore lists: the curriculum's and those for any curriculum (0 leaves only the
-- latter), with the courses their own teachers keep for their classes, never those listed only publicly. Each
-- carries what CatalogueItems does, its class and stage, its size,
-- its learners (those from before Maple's records and those with progress in it), the day it was added, how far
-- this learner is through it, the teacher who set it them (migration 00297) and the teacher's course it opens (0 for
-- none).
SELECT i.id, i.slug, i.kind, i.title, i.board, i.country, i.level, i.subject, i.teacher_name,
       i.teacher_photo_asset, i.photo_asset, i.meta, i.tint, i.price_ugx, i.was_ugx, i.popularity,
       COALESCE(round(avg(r.rating), 1), 0)::float8 AS rating,
       count(r.rating)::bigint AS reviews,
       EXISTS (SELECT 1 FROM catalogue_course_pages p WHERE p.item_id = i.id) AS has_page,
       COALESCE(NULLIF(t.display_name, ''), t.name, '')::text AS curriculum,
       i.class_level, COALESCE(NULLIF(l.learner_label, ''), l.name, '')::text AS stage, i.size_count,
       (i.learners_before + (SELECT count(*) FROM catalogue_progress g WHERE g.item_id = i.id))::bigint AS learners,
       i.added_on,
       COALESCE((SELECT g.progress FROM catalogue_progress g WHERE g.item_id = i.id AND g.learner_id = sqlc.arg(learner)), 0)::float8 AS progress,
       COALESCE((SELECT a.assigned_by FROM catalogue_assignments a WHERE a.item_id = i.id AND a.learner_id = sqlc.arg(learner)), '')::text AS assigned_by,
       COALESCE((SELECT c.id FROM teacher_courses c WHERE c.item_id = i.id AND (c.status = 'published' OR c.status = 'review' AND c.approved IS NOT NULL)), 0)::bigint AS teacher_course
FROM catalogue_items i
LEFT JOIN catalogue_reviews r ON r.item_id = i.id
LEFT JOIN curriculum_curriculumtrack t ON t.id = i.curriculum_id
LEFT JOIN curriculum_educationlevel l ON l.id = i.education_level_id
WHERE i.listing <> 'public'
  AND ((i.published AND (i.curriculum_id = sqlc.arg(curriculum_id)::bigint OR i.curriculum_neutral))
    OR EXISTS (SELECT 1 FROM teacher_courses c JOIN classes_class k ON k.teacher_id = c.teacher_id
               JOIN classes_classenrollment e ON e.enrolled_class_id = k.id AND e.status = 'active'
               WHERE c.item_id = i.id AND (c.status = 'published' OR c.status = 'review' AND c.approved IS NOT NULL) AND c.enrol = 'my_classes' AND e.student_id = sqlc.arg(learner)))
GROUP BY i.id, t.id, l.id
ORDER BY i.popularity DESC, i.id
LIMIT 500;

-- name: LearnerStages :many
-- The stages of a curriculum as a learner chooses between them on Explore, in the curriculum's order.
SELECT l.id, COALESCE(NULLIF(l.learner_label, ''), l.name)::text AS label
FROM curriculum_educationlevel l
WHERE l.track_id = $1
ORDER BY l.id;

-- name: CatalogueItemBySlug :one
-- One published item, with its rating and review count counted from reviews.
SELECT i.id, i.slug, i.kind, i.title, i.board, i.country, i.level, i.subject, i.teacher_name, i.teacher_id,
       i.teacher_photo_asset, i.photo_asset, i.meta, i.tint, i.price_ugx, i.was_ugx, i.popularity,
       COALESCE(round(avg(r.rating), 1), 0)::float8 AS rating,
       count(r.rating)::bigint AS reviews
FROM catalogue_items i
LEFT JOIN catalogue_reviews r ON r.item_id = i.id
WHERE i.slug = $1 AND i.published
GROUP BY i.id;

-- name: CoursePage :one
SELECT badge, sub, tags, hours, trailer_asset, trailer_video_url, includes, features, outcomes, outline, sample, plans
FROM catalogue_course_pages WHERE item_id = $1;

-- name: CourseTeacher :one
-- An item's teacher from their account and, when they have one, their storefront.
SELECT u.full_name, (u.verified_at IS NOT NULL)::boolean AS verified,
       COALESCE(s.handle, '')::text AS handle, COALESCE(s.title, '')::text AS title, s.avatar_asset,
       COALESCE(s.about[1], '')::text AS bio
FROM accounts_user u
LEFT JOIN teacher_storefronts s ON s.user_id = u.id AND s.published
WHERE u.id = $1 AND u.is_active;

-- name: CourseRatingCounts :many
-- How many learners gave each number of stars.
SELECT rating::int AS stars, count(*)::bigint AS learners FROM catalogue_reviews WHERE item_id = $1 GROUP BY rating;

-- name: CourseReviews :many
-- The latest reviews with something written, the learner shown by first name and initial.
SELECT r.rating::int AS stars, r.comment, r.created_at,
       (split_part(u.full_name, ' ', 1) || CASE WHEN split_part(u.full_name, ' ', 2) <> ''
          THEN ' ' || left(split_part(u.full_name, ' ', 2), 1) || '.' ELSE '' END)::text AS learner
FROM catalogue_reviews r
JOIN accounts_user u ON u.id = r.learner_id
WHERE r.item_id = $1 AND r.comment <> ''
ORDER BY r.created_at DESC
LIMIT 6;

-- name: RelatedItems :many
-- Other published items for the same curriculum and level, most popular first.
SELECT i.id, i.slug, i.kind, i.title, i.meta, i.photo_asset, i.price_ugx, i.was_ugx,
       COALESCE(round(avg(r.rating), 1), 0)::float8 AS rating, count(r.rating)::bigint AS reviews
FROM catalogue_items i
LEFT JOIN catalogue_reviews r ON r.item_id = i.id
WHERE i.published AND i.id <> sqlc.arg(item) AND i.board = sqlc.arg(board) AND i.level = sqlc.arg(level)
GROUP BY i.id
ORDER BY i.popularity DESC, i.id
LIMIT 3;

-- name: CatalogueBroughtForward :many
-- For each kind, how many items Maple had before its records began (maple_brought_forward, page 'catalogue',
-- measure 'kind:<kind>'), which Explore's totals add to what it lists (D-14).
SELECT substr(measure, 6)::text AS kind, amount FROM maple_brought_forward
WHERE page = 'catalogue' AND measure LIKE 'kind:%' AND period = 'all'
ORDER BY measure;
