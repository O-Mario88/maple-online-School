-- Curriculum coverage (docs/curriculum-cbc.md phase 7a; specification §56–57). Nothing here is stored: the matrix is
-- computed from the reviews phases 3 and 6c keep and from Maple's published activities and exercises.

-- name: CoverageClass :one
-- A class and the curriculum version its level is covered against: the active one, else the newest approved.
SELECT cl.id, cl.name::text AS name, v.id AS version_id, COALESCE(NULLIF(v.short_name, ''), v.display_name, '')::text AS curriculum_name
FROM curriculum_classlevel cl
JOIN LATERAL (
    SELECT cv.id, cv.short_name, cv.display_name FROM curriculum_curriculumversion cv
    WHERE cv.education_level_id = cl.level_id AND cv.status IN ('approved', 'active')
    ORDER BY (cv.status = 'active') DESC, cv.is_active DESC, cv.id DESC LIMIT 1
) v ON true
WHERE cl.id = sqlc.arg(class_level_id);

-- name: CoverageSubjects :many
-- The subjects the class takes, by name.
SELECT DISTINCT s.id, s.name::text AS name FROM curriculum_subjectcombination sc
JOIN curriculum_subject s ON s.id = sc.subject_id
WHERE sc.class_level_id = sqlc.arg(class_level_id)
ORDER BY name, s.id;

-- name: CoverageTopics :many
-- The class's topics, of one subject or all, in the curriculum's order.
-- What a topic leaves to the school (migration 00076): its group of the school's choice and its optional subtopics.
-- The end-of-cycle assessment constructs the topic counts towards (migration 00080), or, when its subject's assessment
-- guidelines are not held, how many constructs Table 1 gives the subject.
SELECT t.id, t.subject_id, t.name::text AS name, COALESCE(t.choice_group, '')::text AS choice_group,
       COALESCE(t.choice_name, '')::text AS choice_name, COALESCE(t.choice_pick, 0)::int AS choice_pick,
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
WHERE t.class_level_id = sqlc.arg(class_level_id) AND (sqlc.narg(subject_id)::bigint IS NULL OR t.subject_id = sqlc.narg(subject_id))
ORDER BY t.subject_id, t."order", t.id;

-- name: CoverageOutcomes :many
-- Those topics' learning outcomes on the version.
SELECT tc.id, tc.topic_id, COALESCE(tc.code, '')::text AS code, tc.description::text AS description
FROM curriculum_topiccompetency tc
JOIN curriculum_topic tp ON tp.id = tc.topic_id
WHERE tp.class_level_id = sqlc.arg(class_level_id) AND tc.curriculum_version_id = sqlc.arg(version_id)
  AND (sqlc.narg(subject_id)::bigint IS NULL OR tp.subject_id = sqlc.narg(subject_id))
ORDER BY tc.topic_id, tc.id;

-- name: CoverageSignals :many
-- Every Maple resource on those topics, one row per path to a topic: its source (a library item's content type,
-- past_paper, exercise or activity_<kind>), its state (full, partial, review, update or draft) and the outcomes that
-- path names. Only Maple-wide items count; a school's own items are its coverage, not Maple's. Archived, rejected,
-- supplementary and misclassified resources are left out.
WITH topics AS (
    SELECT ct.id, ct.subject_id FROM curriculum_topic ct
    WHERE ct.class_level_id = sqlc.arg(class_level_id)
      AND (sqlc.narg(subject_id)::bigint IS NULL OR ct.subject_id = sqlc.narg(subject_id))
)
-- Library items reviewed in Curriculum review (phase 3) and mapped to a topic.
SELECT m.topic_id, t.subject_id, i.id::text AS ref, i.content_type::text AS source,
       (CASE WHEN i.publication_status = 'draft' THEN 'draft'
             WHEN i.publication_status <> 'published' THEN 'review'
             WHEN a.status = 'aligned' THEN 'full'
             WHEN a.status = 'partially_aligned' THEN 'partial'
             WHEN a.status = 'legacy' THEN 'update'
             ELSE 'review' END)::text AS state,
       COALESCE(array_agg(mc.competency_id) FILTER (WHERE mc.competency_id IS NOT NULL), '{}')::bigint[] AS outcomes
FROM resource_curriculum_mappings m
JOIN topics t ON t.id = m.topic_id
JOIN resources_contentitem i ON i.id = m.content_item_id
LEFT JOIN resource_alignments a ON a.content_item_id = i.id
LEFT JOIN resource_mapping_competencies mc ON mc.mapping_id = m.id
WHERE m.class_level_id = sqlc.arg(class_level_id) AND m.curriculum_version_id = sqlc.arg(version_id)
  AND i.visibility_scope = 'global' AND i.archived_at IS NULL
  AND i.publication_status IN ('published', 'under_review', 'draft')
  AND COALESCE(a.status, 'unverified') NOT IN ('supplementary', 'misclassified', 'archived')
GROUP BY m.topic_id, t.subject_id, i.id, i.content_type, i.publication_status, a.status
UNION ALL
-- Library items placed on a topic (6c): they count once approved in the academic review.
SELECT i.topic_id, t.subject_id, i.id::text, i.content_type::text,
       (CASE WHEN i.publication_status = 'draft' THEN 'draft'
             WHEN i.publication_status = 'published' AND p.approved_review_id IS NOT NULL
                  AND p.curriculum_version_id = sqlc.arg(version_id) THEN 'full'
             ELSE 'review' END)::text,
       COALESCE(array_agg(o.competency_id) FILTER (WHERE o.competency_id IS NOT NULL), '{}')::bigint[]
FROM resources_contentitem i
JOIN topics t ON t.id = i.topic_id
LEFT JOIN library_item_placements p ON p.item_id = i.id
LEFT JOIN library_item_outcomes o ON o.item_id = i.id
WHERE i.visibility_scope = 'global' AND i.archived_at IS NULL
  AND i.publication_status IN ('published', 'under_review', 'draft')
GROUP BY i.topic_id, t.subject_id, i.id, i.content_type, i.publication_status, p.approved_review_id, p.curriculum_version_id
UNION ALL
-- Past papers reviewed and mapped to a topic, question by question.
SELECT m.topic_id, t.subject_id, p.id::text, 'past_paper',
       (CASE WHEN NOT p.published THEN 'draft'
             WHEN a.status = 'aligned' THEN 'full'
             WHEN a.status = 'partially_aligned' THEN 'partial'
             WHEN a.status = 'legacy' THEN 'update'
             ELSE 'review' END)::text,
       COALESCE(array_agg(mc.competency_id) FILTER (WHERE mc.competency_id IS NOT NULL), '{}')::bigint[]
FROM resource_curriculum_mappings m
JOIN topics t ON t.id = m.topic_id
JOIN past_papers p ON p.id = m.past_paper_id
LEFT JOIN resource_alignments a ON a.past_paper_id = p.id
LEFT JOIN resource_mapping_competencies mc ON mc.mapping_id = m.id
WHERE m.class_level_id = sqlc.arg(class_level_id) AND m.curriculum_version_id = sqlc.arg(version_id)
  AND COALESCE(a.status, 'unverified') NOT IN ('supplementary', 'misclassified', 'archived')
GROUP BY m.topic_id, t.subject_id, p.id, p.published, a.status
UNION ALL
-- Maple's exercises, each on one topic, with the outcomes its questions practise.
SELECT e.topic_id, t.subject_id, e.id::text, 'exercise',
       (CASE WHEN e.status = 'published' THEN 'full' ELSE 'draft' END)::text,
       ARRAY(SELECT e.outcome_id WHERE e.outcome_id IS NOT NULL
             UNION SELECT q.outcome_id FROM exercise_questions q WHERE q.exercise_id = e.id AND q.outcome_id IS NOT NULL)::bigint[]
FROM exercises e
JOIN topics t ON t.id = e.topic_id
WHERE e.origin = 'maple' AND e.status IN ('draft', 'published') AND e.curriculum_version_id = sqlc.arg(version_id)
UNION ALL
-- Maple's Activities of Integration, projects and practicals, on each topic they cover, with the outcomes they assess.
SELECT lt.topic_id, t.subject_id, la.id::text, ('activity_' || la.kind)::text,
       (CASE WHEN la.status = 'published' THEN 'full' ELSE 'draft' END)::text,
       COALESCE(array_agg(lc.competency_id) FILTER (WHERE lc.competency_id IS NOT NULL), '{}')::bigint[]
FROM learning_activities la
JOIN learning_activity_topics lt ON lt.activity_id = la.id
JOIN topics t ON t.id = lt.topic_id
LEFT JOIN learning_activity_competencies lc ON lc.activity_id = la.id
WHERE la.origin = 'maple' AND la.status IN ('draft', 'published') AND la.curriculum_version_id = sqlc.arg(version_id)
GROUP BY lt.topic_id, t.subject_id, la.id, la.kind, la.status;

-- name: CoverageEvidence :many
-- How many learners have competency evidence on each outcome of the class's topics.
SELECT ce.competency_id, count(DISTINCT ce.learner_id)::bigint AS learners
FROM competency_evidence ce
JOIN curriculum_topiccompetency tc ON tc.id = ce.competency_id
JOIN curriculum_topic tp ON tp.id = tc.topic_id
WHERE tp.class_level_id = sqlc.arg(class_level_id) AND tc.curriculum_version_id = sqlc.arg(version_id)
  AND (sqlc.narg(subject_id)::bigint IS NULL OR tp.subject_id = sqlc.narg(subject_id))
  AND ce.superseded_at IS NULL
GROUP BY ce.competency_id;

-- name: CoverageExemptions :many
-- The kinds marked not applicable in the class, of one subject or all.
SELECT e.id, e.subject_id, e.topic_id, COALESCE(tp.name, '')::text AS topic_name, e.kind, e.reason,
       COALESCE(u.full_name, '')::text AS created_by_name, e.created_at
FROM coverage_exemptions e
LEFT JOIN curriculum_topic tp ON tp.id = e.topic_id
LEFT JOIN accounts_user u ON u.id = e.created_by
WHERE e.class_level_id = sqlc.arg(class_level_id)
  AND (sqlc.narg(subject_id)::bigint IS NULL OR e.subject_id = sqlc.narg(subject_id))
ORDER BY e.created_at, e.id;

-- name: TopicInClassSubject :one
SELECT EXISTS (SELECT 1 FROM curriculum_topic
               WHERE id = sqlc.arg(topic_id) AND class_level_id = sqlc.arg(class_level_id) AND subject_id = sqlc.arg(subject_id));

-- name: CreateCoverageExemption :many
-- Nothing is returned when the kind is already marked for the same place.
INSERT INTO coverage_exemptions (class_level_id, subject_id, topic_id, kind, reason, created_by)
VALUES (sqlc.arg(class_level_id), sqlc.arg(subject_id), sqlc.narg(topic_id), sqlc.arg(kind), sqlc.arg(reason), sqlc.arg(created_by))
ON CONFLICT DO NOTHING
RETURNING id;

-- name: DeleteCoverageExemption :many
DELETE FROM coverage_exemptions WHERE id = sqlc.arg(id) RETURNING class_level_id, subject_id;
