-- A learner's topic workspace (internal/subjects, docs/curriculum-cbc.md phase 4): a topic's outcomes, and the
-- catalogue items and past paper questions placed on it by the curriculum review (migration 00052). Misclassified
-- and archived resources are never placed; a resource nobody has reviewed is unverified.

-- name: TopicOutcomes :many
-- The topic's outcomes in the curriculum's active version, in the syllabus's order.
SELECT tc.id, tc.description, COALESCE(tc.code, '')::text AS code
FROM curriculum_topiccompetency tc
JOIN curriculum_curriculumversion v ON v.id = tc.curriculum_version_id AND v.is_active
WHERE tc.topic_id = $1
ORDER BY tc.position, tc.id;

-- name: TopicSyllabus :many
-- Where a topic imported from a syllabus Maple holds sits in it (migration 00072): no row until one is imported.
-- What it leaves to the school (migration 00076): the group of topics it is one of, with the group's topics in the
-- curriculum's order, and the optional subtopics the school picks one of.
-- The end-of-cycle assessment constructs the topic counts towards (migration 00080), or, when its subject's assessment
-- guidelines are not held, how many constructs Table 1 gives the subject.
SELECT v.basis, v.short_name, t.competency, t.term, t.periods, t.strand, t.source_pages,
       COALESCE(d.title, '')::text AS source_title, COALESCE(t.choice_name, '')::text AS choice_name,
       COALESCE(t.choice_pick, 0)::int AS choice_pick,
       COALESCE((SELECT array_agg(o.name::text ORDER BY o."order", o.id) FROM curriculum_topic o
                 WHERE o.version_id = t.version_id AND o.class_level_id = t.class_level_id
                   AND o.subject_id = t.subject_id AND o.choice_group = t.choice_group), '{}')::text[] AS choice_options,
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
JOIN curriculum_curriculumversion v ON v.id = t.version_id
LEFT JOIN curriculum_source_documents d ON d.id = t.source_document_id
WHERE t.id = $1;

-- name: TopicItemPlacements :many
-- The catalogue items on a topic: one row for each mapping a reviewer made to it, with the part and the outcomes
-- it covers; then one row for each item the catalogue files under the topic that no reviewer has mapped anywhere
-- (a reviewer's mappings replace the catalogue's one topic). Who may see an item is the library's to decide.
SELECT m.id AS mapping_id, m.content_item_id::text AS item_id, m.part_kind, m.part_label, m.pages,
       COALESCE(a.status, 'unverified')::text AS status,
       COALESCE((SELECT array_agg(mc.competency_id ORDER BY mc.competency_id)
                 FROM resource_mapping_competencies mc WHERE mc.mapping_id = m.id), '{}')::bigint[] AS outcomes
FROM resource_curriculum_mappings m
LEFT JOIN resource_alignments a ON a.content_item_id = m.content_item_id
WHERE m.topic_id = sqlc.arg(topic_id) AND m.content_item_id IS NOT NULL
  AND COALESCE(a.status, 'unverified') NOT IN ('misclassified', 'archived')
UNION ALL
SELECT 0::bigint, i.id::text, '', '', '', COALESCE(a.status, 'unverified')::text, '{}'::bigint[]
FROM resources_contentitem i
LEFT JOIN resource_alignments a ON a.content_item_id = i.id
WHERE i.topic_id = sqlc.arg(topic_id)
  AND NOT EXISTS (SELECT 1 FROM resource_curriculum_mappings m WHERE m.content_item_id = i.id)
  AND COALESCE(a.status, 'unverified') NOT IN ('misclassified', 'archived')
ORDER BY 1;

-- name: TopicPaperQuestions :many
-- The parts of published past papers mapped to a topic, newest paper first, with the paper's label.
SELECT m.id, p.board, p.subject, p.year, p.title, p.exam, p.paper_label, m.part_kind, m.part_label, m.pages, m.marks,
       COALESCE((SELECT array_agg(mc.competency_id ORDER BY mc.competency_id)
                 FROM resource_mapping_competencies mc WHERE mc.mapping_id = m.id), '{}')::bigint[] AS outcomes
FROM resource_curriculum_mappings m
JOIN past_papers p ON p.id = m.past_paper_id AND p.published
LEFT JOIN resource_alignments a ON a.past_paper_id = p.id
WHERE m.topic_id = $1
  AND COALESCE(a.status, 'unverified') NOT IN ('misclassified', 'archived')
ORDER BY p.year DESC, p.id, m.id;
