-- Schemes of work and lesson plans (docs/curriculum-cbc.md phase 6d; migration 00069).

-- name: SchemeSchools :many
-- The schools where the user writes schemes, and whether they approve them there.
SELECT i.id, i.name, i.country_code, i.school_level,
       bool_or(m.role = ANY(sqlc.arg(approver_roles)::text[]))::boolean AS approves
FROM institutions_institutionmembership m
JOIN institutions_institution i ON i.id = m.institution_id
WHERE m.user_id = sqlc.arg(user_id) AND m.status = 'active' AND m.role = ANY(sqlc.arg(writer_roles)::text[])
GROUP BY i.id, i.name, i.country_code, i.school_level
ORDER BY i.name, i.id;

-- name: SchemeSchoolTerms :many
SELECT id, institution_id, name, start_date, end_date FROM scheduling_academicterm
WHERE institution_id = ANY(sqlc.arg(school_ids)::bigint[])
ORDER BY start_date DESC, id DESC;

-- name: SchemeTerm :one
SELECT institution_id, name, start_date, end_date FROM scheduling_academicterm WHERE id = $1;

-- name: SchemeTermNumber :one
-- The term of the class's curriculum that a school's own term mostly falls in, by the ministry's calendar; a term set
-- for the class's level stands before the curriculum's own.
SELECT ct.number::int FROM curriculum_terms ct
JOIN curriculum_educationlevel el ON el.track_id = ct.track_id
JOIN curriculum_classlevel cl ON cl.level_id = el.id AND cl.id = sqlc.arg(class_level_id)
WHERE (ct.level_id IS NULL OR ct.level_id = cl.level_id)
  AND ct.starts_on <= sqlc.arg(term_end)::date AND ct.ends_on >= sqlc.arg(term_start)::date
ORDER BY LEAST(ct.ends_on, sqlc.arg(term_end)::date) - GREATEST(ct.starts_on, sqlc.arg(term_start)::date) DESC, ct.level_id NULLS LAST, ct.id
LIMIT 1;

-- name: SchemeTaughtClasses :many
-- What the user teaches at each school: a class level with the class's subject, or every subject (0) of a class kept
-- without one. A stream's class teacher teaches all of its subjects only in a primary school.
SELECT DISTINCT c.institution_id, c.class_level_id, COALESCE(o.subject_id, 0)::bigint AS subject_id
FROM classes_class c
JOIN curriculum_classlevel cl ON cl.id = c.class_level_id
JOIN curriculum_educationlevel el ON el.id = cl.level_id
LEFT JOIN institutions_institutionsubject o ON o.id = c.institution_subject_id
WHERE c.teacher_id = sqlc.arg(user_id) AND c.institution_id = ANY(sqlc.arg(school_ids)::bigint[])
  AND (NOT c.is_stream OR el.name ILIKE '%primary%')
  AND (c.ends_on IS NULL OR c.ends_on >= (now() AT TIME ZONE 'Africa/Kampala')::date);

-- name: CreateScheme :one
INSERT INTO schemes_of_work (institution_id, term_id, class_level_id, subject_id, author_id, curriculum_version_id)
VALUES (sqlc.arg(institution_id), sqlc.arg(term_id), sqlc.arg(class_level_id), sqlc.arg(subject_id), sqlc.arg(author_id),
        sqlc.narg(curriculum_version_id))
RETURNING id;

-- name: ListSchemes :many
-- The user's own schemes and, at schools where they approve, every scheme; newest change first.
SELECT s.id, s.institution_id, s.status, s.author_id, s.updated_at,
       i.name AS school_name, t.name AS term_name, cl.name AS class_name, sub.name AS subject_name,
       u.full_name AS author_name,
       (SELECT count(*) FROM scheme_entries e WHERE e.scheme_id = s.id)::bigint AS weeks,
       (SELECT count(*) FROM lesson_plans p JOIN scheme_entries e ON e.id = p.entry_id WHERE e.scheme_id = s.id)::bigint AS lessons
FROM schemes_of_work s
JOIN institutions_institution i ON i.id = s.institution_id
JOIN scheduling_academicterm t ON t.id = s.term_id
JOIN curriculum_classlevel cl ON cl.id = s.class_level_id
JOIN curriculum_subject sub ON sub.id = s.subject_id
JOIN accounts_user u ON u.id = s.author_id
WHERE s.author_id = sqlc.arg(user_id) OR s.institution_id = ANY(sqlc.arg(approver_schools)::bigint[])
ORDER BY s.updated_at DESC, s.id DESC;

-- name: SchemeHeader :one
SELECT s.id, s.institution_id, s.term_id, s.class_level_id, s.subject_id, s.author_id, s.curriculum_version_id,
       s.status, s.submitted_at, s.review_decision, s.reviewed_at, s.review_note, s.updated_at,
       i.name AS school_name, t.name AS term_name, t.start_date AS term_start, t.end_date AS term_end,
       cl.name AS class_name, sub.name AS subject_name, u.full_name AS author_name,
       COALESCE(r.full_name, '')::text AS reviewer_name
FROM schemes_of_work s
JOIN institutions_institution i ON i.id = s.institution_id
JOIN scheduling_academicterm t ON t.id = s.term_id
JOIN curriculum_classlevel cl ON cl.id = s.class_level_id
JOIN curriculum_subject sub ON sub.id = s.subject_id
JOIN accounts_user u ON u.id = s.author_id
LEFT JOIN accounts_user r ON r.id = s.reviewed_by
WHERE s.id = $1;

-- name: SchemeEntries :many
SELECT e.id, e.week, e.topic_id, COALESCE(tp.name, '')::text AS topic_name, e.supplementary_topic, e.subtopic,
       e.competency, e.learning_activities, e.teaching_resources, e.assessment_methods, e.periods, e.reflection
FROM scheme_entries e
LEFT JOIN curriculum_topic tp ON tp.id = e.topic_id
WHERE e.scheme_id = $1
ORDER BY e.week, e.position, e.id;

-- name: SchemeEntryOutcomes :many
SELECT eo.entry_id, eo.competency_id FROM scheme_entry_outcomes eo
JOIN scheme_entries e ON e.id = eo.entry_id
WHERE e.scheme_id = $1
ORDER BY eo.entry_id, eo.competency_id;

-- name: SchemeEntryElements :many
SELECT ee.entry_id, ee.element_id FROM scheme_entry_elements ee
JOIN scheme_entries e ON e.id = ee.entry_id
WHERE e.scheme_id = $1
ORDER BY ee.entry_id, ee.element_id;

-- name: SchemeEntryLessons :many
SELECT p.id, p.entry_id, p.title, p.updated_at FROM lesson_plans p
JOIN scheme_entries e ON e.id = p.entry_id
WHERE e.scheme_id = $1
ORDER BY p.entry_id, p.created_at, p.id;

-- name: SchemeTopics :many
-- The class's official topics in the subject, in the curriculum's order, with what each leaves to the school
-- (migration 00076).
-- The end-of-cycle assessment constructs the topic counts towards (migration 00080), or, when its subject's assessment
-- guidelines are not held, how many constructs Table 1 gives the subject.
SELECT t.id, t.name, COALESCE(t.term, 0)::int AS term, COALESCE(t.periods, 0)::int AS periods, t.competency,
       COALESCE(t.choice_group, '')::text AS choice_group, COALESCE(t.choice_name, '')::text AS choice_name,
       COALESCE(t.choice_pick, 0)::int AS choice_pick,
       COALESCE((SELECT array_agg(s.name::text ORDER BY s.position, s.id) FROM curriculum_subtopic s
                 WHERE s.topic_id = t.id AND s.optional), '{}')::text[] AS optional_subtopics,
       COALESCE((SELECT array_agg(k.number::int ORDER BY k.number) FROM curriculum_topic_constructs l
                 JOIN curriculum_assessment_constructs k ON k.id = l.construct_id WHERE l.topic_id = t.id), '{}')::int[] AS construct_numbers,
       COALESCE((SELECT array_agg(k.name::text ORDER BY k.number) FROM curriculum_topic_constructs l
                 JOIN curriculum_assessment_constructs k ON k.id = l.construct_id WHERE l.topic_id = t.id), '{}')::text[] AS construct_names,
       COALESCE((SELECT a.constructs FROM curriculum_subject_assessments a
                 WHERE a.version_id = t.version_id AND a.subject_id = t.subject_id
                   AND NOT EXISTS (SELECT 1 FROM curriculum_assessment_constructs k
                                   WHERE k.version_id = a.version_id AND k.subject_id = a.subject_id)), 0)::int AS constructs_awaited
FROM curriculum_topic t
WHERE t.class_level_id = sqlc.arg(class_level_id) AND t.subject_id = sqlc.arg(subject_id)
ORDER BY t."order", t.id;

-- name: SchemeTopicOutcomes :many
-- The learning outcomes of those topics on the scheme's curriculum version.
SELECT tc.id, tc.topic_id, tc.code, tc.description FROM curriculum_topiccompetency tc
JOIN curriculum_topic tp ON tp.id = tc.topic_id
WHERE tp.class_level_id = sqlc.arg(class_level_id) AND tp.subject_id = sqlc.arg(subject_id)
  AND tc.curriculum_version_id = sqlc.arg(version_id)
ORDER BY tc.topic_id, tc.id;

-- name: SchemeElements :many
-- The generic skills and cross-cutting issues of the scheme's curriculum version.
SELECT id, kind, name FROM curriculum_framework_elements
WHERE version_id = $1 AND kind IN ('generic_skill', 'cross_cutting_issue')
ORDER BY kind DESC, position, id;

-- name: InsertSchemeEntry :one
INSERT INTO scheme_entries (scheme_id, position, week, topic_id, supplementary_topic, subtopic, competency,
    learning_activities, teaching_resources, assessment_methods, periods, reflection)
VALUES (sqlc.arg(scheme_id), sqlc.arg(position), sqlc.arg(week), sqlc.narg(topic_id), sqlc.arg(supplementary_topic),
    sqlc.arg(subtopic), sqlc.arg(competency), sqlc.arg(learning_activities), sqlc.arg(teaching_resources),
    sqlc.arg(assessment_methods), sqlc.narg(periods), sqlc.arg(reflection))
RETURNING id;

-- name: UpdateSchemeEntry :exec
UPDATE scheme_entries SET position = sqlc.arg(position), week = sqlc.arg(week), topic_id = sqlc.narg(topic_id),
    supplementary_topic = sqlc.arg(supplementary_topic), subtopic = sqlc.arg(subtopic), competency = sqlc.arg(competency),
    learning_activities = sqlc.arg(learning_activities), teaching_resources = sqlc.arg(teaching_resources),
    assessment_methods = sqlc.arg(assessment_methods), periods = sqlc.narg(periods), reflection = sqlc.arg(reflection)
WHERE id = sqlc.arg(id) AND scheme_id = sqlc.arg(scheme_id);

-- name: DeleteSchemeEntries :exec
DELETE FROM scheme_entries WHERE scheme_id = sqlc.arg(scheme_id) AND id = ANY(sqlc.arg(ids)::bigint[]);

-- name: CountEntriesLessons :one
SELECT count(*)::bigint FROM lesson_plans WHERE entry_id = ANY(sqlc.arg(ids)::bigint[]);

-- name: ClearSchemeEntryOutcomes :exec
DELETE FROM scheme_entry_outcomes WHERE entry_id IN (SELECT id FROM scheme_entries WHERE scheme_id = $1);

-- name: ClearSchemeEntryElements :exec
DELETE FROM scheme_entry_elements WHERE entry_id IN (SELECT id FROM scheme_entries WHERE scheme_id = $1);

-- name: AddSchemeEntryOutcomes :exec
INSERT INTO scheme_entry_outcomes (entry_id, competency_id)
SELECT sqlc.arg(entry_id), unnest(sqlc.arg(ids)::bigint[]) ON CONFLICT DO NOTHING;

-- name: AddSchemeEntryElements :exec
INSERT INTO scheme_entry_elements (entry_id, element_id)
SELECT sqlc.arg(entry_id), unnest(sqlc.arg(ids)::bigint[]) ON CONFLICT DO NOTHING;

-- name: SetSchemeStatus :exec
-- Saving or submitting: submitted_at is set when it is submitted.
UPDATE schemes_of_work SET status = sqlc.arg(status), updated_at = now(),
    submitted_at = CASE WHEN sqlc.arg(status)::text = 'draft' THEN submitted_at ELSE now() END
WHERE id = sqlc.arg(id);

-- name: TouchScheme :exec
UPDATE schemes_of_work SET updated_at = now() WHERE id = $1;

-- name: ReviewScheme :exec
UPDATE schemes_of_work SET status = sqlc.arg(status), review_decision = sqlc.arg(decision), reviewed_by = sqlc.arg(reviewer),
    reviewed_at = now(), review_note = sqlc.arg(note), updated_at = now()
WHERE id = sqlc.arg(id);

-- name: CountSchemeLessons :one
SELECT count(*)::bigint FROM lesson_plans p JOIN scheme_entries e ON e.id = p.entry_id WHERE e.scheme_id = $1;

-- name: DeleteScheme :exec
DELETE FROM schemes_of_work WHERE id = $1;

-- name: CreateLessonPlan :one
INSERT INTO lesson_plans (entry_id, title, activities, assessment)
VALUES (sqlc.arg(entry_id), sqlc.arg(title), sqlc.arg(activities), sqlc.arg(assessment))
RETURNING id;

-- name: LessonPlan :one
SELECT p.id, p.entry_id, p.title, p.strategies, p.minutes, p.prior_learning, p.introduction, p.activities,
       p.facilitation, p.application, p.assessment, p.reflection, p.follow_up, p.updated_at,
       e.scheme_id, e.week, e.topic_id, COALESCE(tp.name, e.supplementary_topic)::text AS topic_name, e.subtopic
FROM lesson_plans p
JOIN scheme_entries e ON e.id = p.entry_id
LEFT JOIN curriculum_topic tp ON tp.id = e.topic_id
WHERE p.id = $1;

-- name: UpdateLessonPlan :exec
UPDATE lesson_plans SET title = sqlc.arg(title), strategies = sqlc.arg(strategies), minutes = sqlc.narg(minutes),
    prior_learning = sqlc.arg(prior_learning), introduction = sqlc.arg(introduction), activities = sqlc.arg(activities),
    facilitation = sqlc.arg(facilitation), application = sqlc.arg(application), assessment = sqlc.arg(assessment),
    reflection = sqlc.arg(reflection), follow_up = sqlc.arg(follow_up), updated_at = now()
WHERE id = sqlc.arg(id);

-- name: DeleteLessonPlan :exec
DELETE FROM lesson_plans WHERE id = $1;

-- name: EntryOutcomes :many
SELECT tc.id, tc.code, tc.description FROM scheme_entry_outcomes eo
JOIN curriculum_topiccompetency tc ON tc.id = eo.competency_id
WHERE eo.entry_id = $1
ORDER BY tc.id;

-- name: LessonPlanOutcomes :many
SELECT competency_id FROM lesson_plan_outcomes WHERE plan_id = $1 ORDER BY competency_id;

-- name: ClearLessonPlanOutcomes :exec
DELETE FROM lesson_plan_outcomes WHERE plan_id = $1;

-- name: AddLessonPlanOutcomes :exec
INSERT INTO lesson_plan_outcomes (plan_id, competency_id)
SELECT sqlc.arg(plan_id), unnest(sqlc.arg(ids)::bigint[]) ON CONFLICT DO NOTHING;

-- name: ClearLessonPlanResources :exec
DELETE FROM lesson_plan_resources WHERE plan_id = $1;

-- name: AddLessonPlanResource :exec
INSERT INTO lesson_plan_resources (plan_id, position, kind, item_id, activity_id, exercise_id)
VALUES (sqlc.arg(plan_id), sqlc.arg(position), sqlc.arg(kind), sqlc.narg(item_id), sqlc.narg(activity_id), sqlc.narg(exercise_id));

-- name: LessonPlanResources :many
SELECT r.kind,
       COALESCE(r.item_id::text, r.activity_id::text, r.exercise_id::text)::text AS ref,
       COALESCE(i.title, a.title, x.title)::text AS title,
       COALESCE(i.content_type, a.kind, x.difficulty)::text AS detail
FROM lesson_plan_resources r
LEFT JOIN resources_contentitem i ON i.id = r.item_id
LEFT JOIN learning_activities a ON a.id = r.activity_id
LEFT JOIN exercises x ON x.id = r.exercise_id
WHERE r.plan_id = $1
ORDER BY r.position;

-- name: AvailableLibraryItems :many
-- Library items of the class and subject the author's school may use: published for all of Maple or for the school,
-- or the author's own. Those on the week's topic come first.
SELECT i.id::text AS ref, i.title::text AS title, i.content_type::text AS detail
FROM resources_contentitem i
WHERE i.class_level_id = sqlc.arg(class_level_id) AND i.subject_id = sqlc.arg(subject_id) AND i.archived_at IS NULL
  AND (i.uploaded_by_id = sqlc.arg(author_id)
       OR (i.publication_status = 'published'
           AND (i.visibility_scope = 'global'
                OR (i.visibility_scope = 'institution' AND i.owner_institution_id = sqlc.arg(institution_id)))))
ORDER BY (i.topic_id IS NOT DISTINCT FROM sqlc.narg(topic_id)) DESC, i.title
LIMIT 100;

-- name: AvailableActivities :many
-- Published Activities of Integration, projects and practicals of the class and subject: Maple's or the school's.
SELECT a.id::text AS ref, a.title, a.kind AS detail
FROM learning_activities a
WHERE a.class_level_id = sqlc.arg(class_level_id) AND a.subject_id = sqlc.arg(subject_id) AND a.status = 'published'
  AND (a.origin = 'maple' OR a.institution_id = sqlc.arg(institution_id))
  AND NOT a.follow_up_only
ORDER BY a.kind, a.title
LIMIT 100;

-- name: AvailableExercises :many
-- Published exercises of the class and subject, Maple's or the school's; those on the week's topic first.
SELECT x.id::text AS ref, x.title, x.difficulty AS detail
FROM exercises x
WHERE x.class_level_id = sqlc.arg(class_level_id) AND x.subject_id = sqlc.arg(subject_id) AND x.status = 'published'
  AND (x.origin = 'maple' OR x.institution_id = sqlc.arg(institution_id))
ORDER BY (x.topic_id IS NOT DISTINCT FROM sqlc.narg(topic_id)) DESC, x.title
LIMIT 100;

-- name: SchemeApprovers :many
SELECT DISTINCT m.user_id FROM institutions_institutionmembership m
WHERE m.institution_id = sqlc.arg(school) AND m.status = 'active' AND m.role = ANY(sqlc.arg(roles)::text[])
ORDER BY m.user_id;
