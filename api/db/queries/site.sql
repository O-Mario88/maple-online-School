-- The public site's content and images (internal/site).

-- name: SiteContent :one
SELECT body FROM site_content WHERE key = $1;

-- name: SiteAsset :one
SELECT content_type, bytes, updated_at FROM site_assets WHERE key = $1;

-- name: SiteFigures :one
-- The homepage's figures, counted: active learners, verified teachers, verified schools, and the
-- countries active people and schools are in.
SELECT
  (SELECT count(*) FROM accounts_user WHERE role = 'student' AND is_active)::bigint AS learners,
  (SELECT count(*) FROM accounts_user WHERE role = 'teacher' AND is_active AND verified_at IS NOT NULL)::bigint AS teachers,
  (SELECT count(*) FROM institutions_institution WHERE is_active AND verified_at IS NOT NULL)::bigint AS schools,
  (SELECT count(DISTINCT c) FROM (
     SELECT country_code AS c FROM accounts_user WHERE is_active
     UNION SELECT country_code FROM institutions_institution WHERE is_active
   ) x WHERE c <> '')::bigint AS countries;

-- name: SiteSchemeTopics :many
-- The schools page's sample schemes of work: for each education level of an open country, the class
-- and subject with the most topics (then the higher class, then the subject's id), with that pair's
-- topics in the curriculum's order and each topic's objectives, its competencies in an active version
-- of the track. Levels come in their classes' grade order.
WITH pairs AS (
  SELECT cl.level_id, t.class_level_id, t.subject_id, count(*) AS topics, max(cl.internal_canonical_grade) AS grade
  FROM curriculum_topic t JOIN curriculum_classlevel cl ON cl.id = t.class_level_id
  GROUP BY cl.level_id, t.class_level_id, t.subject_id
), chosen AS (
  SELECT DISTINCT ON (level_id) level_id, class_level_id, subject_id
  FROM pairs ORDER BY level_id, topics DESC, grade DESC, subject_id
)
SELECT tr.name AS track, co.name AS country, el.name AS level, cl.name AS class_name, s.name AS subject,
  t.name AS topic, t."order" AS position,
  coalesce(array_agg(tc.description ORDER BY tc.id) FILTER (WHERE tc.id IS NOT NULL), '{}')::text[] AS objectives
FROM chosen c
JOIN curriculum_educationlevel el ON el.id = c.level_id
JOIN curriculum_curriculumtrack tr ON tr.id = el.track_id
JOIN curriculum_country co ON co.id = tr.country_id AND co.active
JOIN curriculum_classlevel cl ON cl.id = c.class_level_id
JOIN curriculum_subject s ON s.id = c.subject_id
JOIN curriculum_topic t ON t.class_level_id = c.class_level_id AND t.subject_id = c.subject_id
LEFT JOIN curriculum_topiccompetency tc ON tc.topic_id = t.id AND tc.curriculum_version_id IN (
  SELECT v.id FROM curriculum_curriculumversion v WHERE v.is_active AND v.track_id = tr.id)
GROUP BY tr.id, tr.name, co.name, el.id, el.name, cl.name, s.name, t.id, t.name, t."order"
ORDER BY tr.name, tr.id,
  (SELECT min(g.internal_canonical_grade) FROM curriculum_classlevel g WHERE g.level_id = el.id), el.id,
  t."order", t.id;
