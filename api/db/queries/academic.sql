-- The academic context (docs/global-curriculum-spec.md §5, plan step G3): every curriculum an account studies, worked
-- out from its own records. Read-only.

-- name: AcademicEnrolments :many
-- The account's own set-up (studied independently), then for each school and curriculum it has an active class in,
-- the class level most of those classes are at (then the highest). Each comes with its curriculum, the level's
-- current version (active, then approved, then the newest) and, at a school, the term running today; 0 where
-- there is none.
WITH classes AS (
    SELECT DISTINCT ON (c.institution_id, el.track_id) el.track_id, cl.id AS class_level_id, c.institution_id
    FROM classes_classenrollment e
    JOIN classes_class c ON c.id = e.enrolled_class_id
    JOIN curriculum_classlevel cl ON cl.id = c.class_level_id
    JOIN curriculum_educationlevel el ON el.id = cl.level_id
    WHERE e.student_id = sqlc.arg(account_id) AND e.status = 'active'
    GROUP BY c.institution_id, el.track_id, cl.id, cl.internal_canonical_grade
    ORDER BY c.institution_id, el.track_id, count(*) DESC, cl.internal_canonical_grade DESC, cl.id
), enrolments AS (
    SELECT 0 AS rank, s.track_id, s.class_level_id, NULL::bigint AS institution_id
    FROM account_setups s WHERE s.account_id = sqlc.arg(account_id)
    UNION ALL
    SELECT 1, track_id, class_level_id, institution_id FROM classes
)
SELECT t.id AS track_id, COALESCE(t.code, '')::text AS code, COALESCE(NULLIF(t.display_name, ''), t.name)::text AS curriculum,
       el.id AS education_level_id, cl.id AS class_level_id, cl.name::text AS grade_code, e.institution_id,
       COALESCE((SELECT v.id FROM curriculum_curriculumversion v WHERE v.education_level_id = el.id
        ORDER BY (v.status = 'active') DESC, (v.status = 'approved') DESC, v.is_active DESC, v.id DESC LIMIT 1), 0)::bigint AS version_id,
       COALESCE((SELECT a.id FROM scheduling_academicterm a
        WHERE a.institution_id = e.institution_id AND a.is_active AND current_date BETWEEN a.start_date AND a.end_date
        ORDER BY a.start_date DESC, a.id DESC LIMIT 1), 0)::bigint AS term_id,
       (e.rank = 0)::boolean AS own
FROM enrolments e
JOIN curriculum_curriculumtrack t ON t.id = e.track_id
JOIN curriculum_classlevel cl ON cl.id = e.class_level_id
JOIN curriculum_educationlevel el ON el.id = cl.level_id
ORDER BY e.rank, t.id, e.institution_id NULLS LAST;

-- name: AcademicAccount :one
-- Where the account lives and the time zone its times are shown in, apart from any curriculum.
SELECT COALESCE(country_code, '')::text AS residence, COALESCE(time_zone, '')::text AS time_zone FROM accounts_user WHERE id = $1;
