-- The public site's content and images (internal/site).

-- name: SiteContent :one
SELECT body FROM site_content WHERE key = $1;

-- name: SiteAsset :one
SELECT content_type, bytes, updated_at FROM site_assets WHERE key = $1;

-- name: SiteFigures :one
-- The homepage's and about page's figures, counted: active learners, verified teachers, verified
-- schools, the countries active people and schools are in, and the books and resources Maple holds
-- (counted as SiteReach counts them). Each adds what Maple counted before its records began, brought forward
-- (maple_brought_forward, page 'site').
SELECT
  ((SELECT count(*) FROM accounts_user WHERE role = 'student' AND is_active)
   + COALESCE((SELECT amount FROM maple_brought_forward WHERE page = 'site' AND measure = 'learners' AND period = 'all'), 0))::bigint AS learners,
  ((SELECT count(*) FROM accounts_user WHERE role = 'teacher' AND is_active AND verified_at IS NOT NULL)
   + COALESCE((SELECT amount FROM maple_brought_forward WHERE page = 'site' AND measure = 'teachers' AND period = 'all'), 0))::bigint AS teachers,
  ((SELECT count(*) FROM institutions_institution WHERE is_active AND verified_at IS NOT NULL)
   + COALESCE((SELECT amount FROM maple_brought_forward WHERE page = 'site' AND measure = 'schools' AND period = 'all'), 0))::bigint AS schools,
  ((SELECT count(DISTINCT c) FROM (
     SELECT country_code AS c FROM accounts_user WHERE is_active
     UNION SELECT country_code FROM institutions_institution WHERE is_active
   ) x WHERE c <> '')
   + COALESCE((SELECT amount FROM maple_brought_forward WHERE page = 'site' AND measure = 'countries' AND period = 'all'), 0))::bigint AS countries,
  ((SELECT count(*) FROM resources_contentitem WHERE publication_status = 'published' AND moderation_status = 'approved')
   + (SELECT count(*) FROM past_papers WHERE published)
   + COALESCE((SELECT amount FROM maple_brought_forward WHERE page = 'site' AND measure = 'resources' AND period = 'all'), 0))::bigint AS resources;

-- name: SiteReach :one
-- The sign-in and sign-up panel's figures, counted (with what Maple counted before its records began, D-14): active learners, verified schools, and the books
-- and resources Maple holds (published, approved library items and published past papers).
SELECT
  ((SELECT count(*) FROM accounts_user WHERE role = 'student' AND is_active)
   + COALESCE((SELECT amount FROM maple_brought_forward WHERE page = 'site' AND measure = 'learners' AND period = 'all'), 0))::bigint AS learners,
  ((SELECT count(*) FROM institutions_institution WHERE is_active AND verified_at IS NOT NULL)
   + COALESCE((SELECT amount FROM maple_brought_forward WHERE page = 'site' AND measure = 'schools' AND period = 'all'), 0))::bigint AS schools,
  ((SELECT count(*) FROM resources_contentitem WHERE publication_status = 'published' AND moderation_status = 'approved')
   + (SELECT count(*) FROM past_papers WHERE published)
   + COALESCE((SELECT amount FROM maple_brought_forward WHERE page = 'site' AND measure = 'resources' AND period = 'all'), 0))::bigint AS resources;

-- name: SiteSchemeTopics :many
-- The schools page's sample schemes of work: for each education level of an open country, the class
-- and subject with the most topics (then the higher class, then the subject's id), with that pair's
-- topics in the curriculum's order and each topic's objectives, its competencies in an active version
-- of the track. Levels come in their classes' grade order.
WITH pairs AS (
  SELECT cl.level_id, t.class_level_id, t.subject_id, count(*) AS topics, max(cl.internal_canonical_grade) AS grade
  FROM curriculum_topic t JOIN curriculum_classlevel cl ON cl.id = t.class_level_id AND cl.offered
  GROUP BY cl.level_id, t.class_level_id, t.subject_id
), chosen AS (
  SELECT DISTINCT ON (level_id) level_id, class_level_id, subject_id
  FROM pairs ORDER BY level_id, topics DESC, grade DESC, subject_id
)
SELECT tr.name AS track, co.name AS country, el.name AS level,
  (SELECT g.name FROM curriculum_classlevel g WHERE g.level_id = el.id AND g.offered ORDER BY g.internal_canonical_grade, g.id LIMIT 1)::text AS first_class,
  (SELECT g.name FROM curriculum_classlevel g WHERE g.level_id = el.id AND g.offered ORDER BY g.internal_canonical_grade DESC, g.id DESC LIMIT 1)::text AS last_class,
  cl.name AS class_name, s.name AS subject,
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
  (SELECT min(g.internal_canonical_grade) FROM curriculum_classlevel g WHERE g.level_id = el.id AND g.offered), el.id,
  t."order", t.id;

-- name: SiteTrusted :many
-- The schools page's trusted strip: the curriculum boards of open countries that have topics, then the
-- open schools verified and published on the School Network, the most learners first.
SELECT kind, name, detail FROM (
  SELECT 'curriculum'::text AS kind, tr.name::text AS name, co.name::text AS detail, 0 AS learners, tr.id AS id
  FROM curriculum_curriculumtrack tr JOIN curriculum_country co ON co.id = tr.country_id AND co.active
  WHERE EXISTS (SELECT 1 FROM curriculum_topic t
    JOIN curriculum_classlevel cl ON cl.id = t.class_level_id
    JOIN curriculum_educationlevel el ON el.id = cl.level_id WHERE el.track_id = tr.id)
  UNION ALL
  SELECT 'school', i.name::text, p.town, p.learners, i.id
  FROM network_profiles p JOIN institutions_institution i ON i.id = p.school_id
  WHERE i.is_active AND p.verified_at IS NOT NULL AND p.published_at IS NOT NULL
) items
ORDER BY kind = 'school', learners DESC, name, id
LIMIT sqlc.arg(most);

-- name: SiteSchoolResults :one
-- The schools page's results, from every open school's own records: its learners (active student members),
-- the work they handed in over the last 30 days, their marked work over the last year (each learner's rise
-- is their latest mark less their first, in percentage points), and this term's school registers. The
-- figures are counts and sums; the Go code turns them into shares and hides any too few learners are behind.
WITH learners AS (
  SELECT DISTINCT m.user_id, m.institution_id FROM institutions_institutionmembership m
  JOIN institutions_institution i ON i.id = m.institution_id AND i.is_active
  WHERE m.role = 'student' AND m.status = 'active'
), marks AS (
  SELECT s.student_id, s.submitted_at, s.id, g.score / a.max_score * 100 AS pct
  FROM grading_graderecord g
  JOIN assessments_submission s ON s.id = g.submission_id
  JOIN assessments_assessment a ON a.id = s.assessment_id
  WHERE a.max_score > 0 AND s.submitted_at >= now() - interval '365 days'
    AND s.student_id IN (SELECT user_id FROM learners)
), rises AS (
  SELECT (array_agg(pct ORDER BY submitted_at DESC, id DESC))[1] - (array_agg(pct ORDER BY submitted_at, id))[1] AS rise
  FROM marks GROUP BY student_id HAVING count(*) >= 2
), register AS (
  SELECT r.student_id, r.status FROM attendance_dailyregister r
  JOIN scheduling_academicterm t ON t.id = r.term_id AND t.is_active
  WHERE r.student_id IN (SELECT user_id FROM learners)
)
SELECT
  (SELECT count(DISTINCT user_id) FROM learners)::bigint AS learners,
  (SELECT count(DISTINCT institution_id) FROM learners)::bigint AS schools,
  (SELECT count(DISTINCT s.student_id) FROM assessments_submission s
   WHERE s.submitted_at >= now() - interval '30 days' AND s.student_id IN (SELECT user_id FROM learners))::bigint AS active_learners,
  (SELECT count(*) FROM rises)::bigint AS rising_learners,
  (SELECT coalesce(sum(rise), 0) FROM rises)::float8 AS rise_points,
  (SELECT count(DISTINCT student_id) FROM marks)::bigint AS marked_learners,
  (SELECT count(*) FROM marks)::bigint AS marks,
  (SELECT count(*) FROM marks WHERE pct >= sqlc.arg(pass_mark)::float8)::bigint AS passed_marks,
  (SELECT count(DISTINCT student_id) FROM register)::bigint AS registered_learners,
  (SELECT count(*) FROM register)::bigint AS register_marks,
  (SELECT count(*) FROM register WHERE status IN ('present', 'late'))::bigint AS attended_marks;
