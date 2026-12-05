-- +goose Up
-- Resource alignment (docs/curriculum-cbc.md, phase 3): how each catalogue resource and past paper stands against a
-- level's curriculum version, where it maps (the whole resource, or a chapter, section or question) and what changed.
-- Nothing is copied: a book mapped to five topics is still one resources_contentitem. A resource with no alignment
-- row is unverified; reviewing it never changes the resource itself.

CREATE TABLE resource_alignments (
    id                    bigserial PRIMARY KEY,
    content_item_id       uuid        UNIQUE REFERENCES resources_contentitem(id) ON DELETE CASCADE,
    past_paper_id         bigint      UNIQUE REFERENCES past_papers(id) ON DELETE CASCADE,
    curriculum_version_id bigint      NOT NULL REFERENCES curriculum_curriculumversion(id),
    status                text        NOT NULL CHECK (status IN ('aligned', 'partially_aligned', 'supplementary', 'legacy',
                                                                  'unverified', 'misclassified', 'archived')),
    note                  text        NOT NULL DEFAULT '' CHECK (length(note) <= 2000),
    reviewed_by           bigint      REFERENCES accounts_user(id) ON DELETE SET NULL,
    reviewed_at           timestamptz,
    CHECK ((content_item_id IS NULL) <> (past_paper_id IS NULL))
);
CREATE INDEX resource_alignments_version_status ON resource_alignments (curriculum_version_id, status);

CREATE TABLE resource_curriculum_mappings (
    id                    bigserial PRIMARY KEY,
    content_item_id       uuid        REFERENCES resources_contentitem(id) ON DELETE CASCADE,
    past_paper_id         bigint      REFERENCES past_papers(id) ON DELETE CASCADE,
    curriculum_version_id bigint      NOT NULL REFERENCES curriculum_curriculumversion(id),
    class_level_id        bigint      NOT NULL REFERENCES curriculum_classlevel(id),
    subject_id            bigint      NOT NULL REFERENCES curriculum_subject(id),
    topic_id              bigint      REFERENCES curriculum_topic(id),
    part_kind             text        NOT NULL CHECK (part_kind IN ('whole', 'chapter', 'section', 'question')),
    part_label            text        NOT NULL DEFAULT '' CHECK (length(part_label) <= 200),
    pages                 text        NOT NULL DEFAULT '' CHECK (pages ~ '^([0-9]{1,4}([–-][0-9]{1,4})?)?$'),
    marks                 integer     CHECK (marks IS NULL OR marks BETWEEN 1 AND 500),
    created_by            bigint      REFERENCES accounts_user(id) ON DELETE SET NULL,
    created_at            timestamptz NOT NULL DEFAULT now(),
    CHECK ((content_item_id IS NULL) <> (past_paper_id IS NULL)),
    CHECK (part_kind = 'whole' OR part_label <> '')
);
CREATE INDEX resource_mappings_item ON resource_curriculum_mappings (content_item_id) WHERE content_item_id IS NOT NULL;
CREATE INDEX resource_mappings_paper ON resource_curriculum_mappings (past_paper_id) WHERE past_paper_id IS NOT NULL;
CREATE INDEX resource_mappings_topic ON resource_curriculum_mappings (topic_id) WHERE topic_id IS NOT NULL;
CREATE INDEX resource_mappings_class_subject ON resource_curriculum_mappings (class_level_id, subject_id);

-- The outcomes (topic competencies) and framework elements (generic skills, cross-cutting issues) a mapping covers.
CREATE TABLE resource_mapping_competencies (
    mapping_id    bigint NOT NULL REFERENCES resource_curriculum_mappings(id) ON DELETE CASCADE,
    competency_id bigint NOT NULL REFERENCES curriculum_topiccompetency(id) ON DELETE CASCADE,
    PRIMARY KEY (mapping_id, competency_id)
);
CREATE TABLE resource_mapping_elements (
    mapping_id bigint NOT NULL REFERENCES resource_curriculum_mappings(id) ON DELETE CASCADE,
    element_id bigint NOT NULL REFERENCES curriculum_framework_elements(id) ON DELETE CASCADE,
    PRIMARY KEY (mapping_id, element_id)
);

-- Every review change, kept even if the resource later goes (resource_ref is the item's uuid or the paper's id).
CREATE TABLE resource_alignment_events (
    id            bigserial PRIMARY KEY,
    resource_kind text        NOT NULL CHECK (resource_kind IN ('items', 'papers')),
    resource_ref  text        NOT NULL,
    action        text        NOT NULL CHECK (action IN ('status', 'mapping_added', 'mapping_removed')),
    detail        jsonb       NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(detail) = 'object'),
    actor_id      bigint      REFERENCES accounts_user(id) ON DELETE SET NULL,
    created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX resource_alignment_events_ref ON resource_alignment_events (resource_kind, resource_ref, id DESC);

-- What a past paper is (specification §24). Every existing paper is unclassified until a reviewer labels it: none is
-- assumed to be a CBC or an official UNEB paper.
ALTER TABLE past_papers ADD COLUMN paper_label text NOT NULL DEFAULT 'unclassified'
    CHECK (paper_label IN ('unclassified', 'cbc', 'legacy', 'topic_practice', 'school', 'maple_practice', 'official_uneb'));

-- The resources a level's review covers, one row per resource and level: a resource belongs to its own class's level
-- (a paper to the level whose exam board it is, education_level_exams) and to every level it has been mapped to.
CREATE VIEW resource_alignment_scope AS
WITH item_levels AS (
    SELECT i.id, COALESCE(cl.level_id, i.education_level_id) AS level_id
    FROM resources_contentitem i LEFT JOIN curriculum_classlevel cl ON cl.id = i.class_level_id
    UNION
    SELECT m.content_item_id, cl.level_id
    FROM resource_curriculum_mappings m JOIN curriculum_classlevel cl ON cl.id = m.class_level_id
    WHERE m.content_item_id IS NOT NULL
), paper_levels AS (
    SELECT p.id, x.education_level_id AS level_id
    FROM past_papers p JOIN education_level_exams x ON x.board = p.board
    UNION
    SELECT m.past_paper_id, cl.level_id
    FROM resource_curriculum_mappings m JOIN curriculum_classlevel cl ON cl.id = m.class_level_id
    WHERE m.past_paper_id IS NOT NULL
)
SELECT il.level_id, 'items'::text AS kind, i.id::text AS ref, i.title::text AS title, i.content_type::text AS type,
       COALESCE(cl.name, '')::text AS class_name, COALESCE(s.name, '')::text AS subject_name,
       COALESCE(a.status, 'unverified') AS status, ''::text AS paper_label, a.reviewed_at,
       (SELECT count(*) FROM resource_curriculum_mappings m WHERE m.content_item_id = i.id) AS mappings
FROM item_levels il
JOIN resources_contentitem i ON i.id = il.id
LEFT JOIN curriculum_classlevel cl ON cl.id = i.class_level_id
LEFT JOIN curriculum_subject s ON s.id = i.subject_id
LEFT JOIN resource_alignments a ON a.content_item_id = i.id
WHERE il.level_id IS NOT NULL
UNION ALL
SELECT pl.level_id, 'papers', p.id::text, p.title, 'past_paper', '', p.subject_name,
       COALESCE(a.status, 'unverified'), p.paper_label, a.reviewed_at,
       (SELECT count(*) FROM resource_curriculum_mappings m WHERE m.past_paper_id = p.id)
FROM paper_levels pl
JOIN past_papers p ON p.id = pl.id
LEFT JOIN resource_alignments a ON a.past_paper_id = p.id;

-- +goose Down
DROP VIEW resource_alignment_scope;
ALTER TABLE past_papers DROP COLUMN paper_label;
DROP TABLE resource_alignment_events;
DROP TABLE resource_mapping_elements;
DROP TABLE resource_mapping_competencies;
DROP TABLE resource_curriculum_mappings;
DROP TABLE resource_alignments;
