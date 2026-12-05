-- +goose Up
-- Activities of Integration and the rubric engine (docs/curriculum-cbc.md, phase 5a; specification §28, 35, 36).
-- An activity sets a real-life situation and a task for one class and subject, mapped to the curriculum. A learner
-- works on it in an attempt and hands in evidence; a teacher assesses the attempt against the activity's rubric.
-- Only a teacher's level for a criterion that assesses an outcome becomes competency evidence. Opening, starting or
-- submitting an activity never does, and neither does a learner's view of their own work.

-- A rubric. Maple's and a school's are formative. An official rubric names the document it comes from; none can be
-- made until NCDC or UNEB assessment guidance is held.
CREATE TABLE assessment_rubrics (
    id                 bigserial PRIMARY KEY,
    title              text        NOT NULL CHECK (length(title) BETWEEN 1 AND 200),
    objective          text        NOT NULL DEFAULT '' CHECK (length(objective) <= 1000),
    origin             text        NOT NULL CHECK (origin IN ('maple_formative', 'school_formative', 'official')),
    source_document_id bigint      REFERENCES curriculum_source_documents(id),
    moderation_status  text        NOT NULL DEFAULT 'not_moderated' CHECK (moderation_status IN ('not_moderated', 'moderated')),
    institution_id     bigint      REFERENCES institutions_institution(id) ON DELETE CASCADE,
    created_by         bigint      REFERENCES accounts_user(id) ON DELETE SET NULL,
    created_at         timestamptz NOT NULL DEFAULT now(),
    CHECK (origin <> 'official' OR source_document_id IS NOT NULL),
    CHECK ((origin = 'school_formative') = (institution_id IS NOT NULL))
);

-- A criterion: what is assessed, the evidence to look for and what each of Maple's formative levels looks like.
-- The levels are Maple's (further practice recommended, developing, demonstrating competency), not an NCDC scale.
CREATE TABLE assessment_rubric_criteria (
    id                          bigserial PRIMARY KEY,
    rubric_id                   bigint   NOT NULL REFERENCES assessment_rubrics(id) ON DELETE CASCADE,
    position                    smallint NOT NULL CHECK (position BETWEEN 1 AND 12),
    name                        text     NOT NULL CHECK (length(name) BETWEEN 1 AND 120),
    competency_id               bigint   REFERENCES curriculum_topiccompetency(id) ON DELETE SET NULL,
    evidence                    text     NOT NULL DEFAULT '' CHECK (length(evidence) <= 500),
    descriptor_further_practice text     NOT NULL CHECK (length(descriptor_further_practice) BETWEEN 1 AND 500),
    descriptor_developing       text     NOT NULL CHECK (length(descriptor_developing) BETWEEN 1 AND 500),
    descriptor_demonstrating    text     NOT NULL CHECK (length(descriptor_demonstrating) BETWEEN 1 AND 500),
    max_marks                   smallint CHECK (max_marks IS NULL OR max_marks BETWEEN 1 AND 100),
    UNIQUE (rubric_id, position)
);

-- An activity. Kind is 'integration' here; project work and practical activities add theirs (phases 5b, 5c).
CREATE TABLE learning_activities (
    id                    bigserial PRIMARY KEY,
    kind                  text        NOT NULL CHECK (kind IN ('integration')),
    title                 text        NOT NULL CHECK (length(title) BETWEEN 1 AND 200),
    framing               text        NOT NULL DEFAULT '' CHECK (length(framing) <= 200),
    curriculum_version_id bigint      NOT NULL REFERENCES curriculum_curriculumversion(id),
    class_level_id        bigint      NOT NULL REFERENCES curriculum_classlevel(id),
    subject_id            bigint      NOT NULL REFERENCES curriculum_subject(id),
    term_id               bigint      REFERENCES scheduling_academicterm(id) ON DELETE SET NULL,
    scenario              text        NOT NULL DEFAULT '' CHECK (length(scenario) <= 4000),
    supporting_info       text        NOT NULL DEFAULT '' CHECK (length(supporting_info) <= 8000),
    tasks                 text[]      NOT NULL DEFAULT '{}' CHECK (cardinality(tasks) <= 10),
    expected_output       text        NOT NULL DEFAULT '' CHECK (length(expected_output) <= 1000),
    materials             text        NOT NULL DEFAULT '' CHECK (length(materials) <= 2000),
    minutes               integer     CHECK (minutes IS NULL OR minutes BETWEEN 10 AND 10080),
    evidence_kinds        text[]      NOT NULL DEFAULT '{}' CHECK (evidence_kinds <@ ARRAY['written_report', 'data_calculations',
                                          'observations', 'recommended_solution']::text[]),
    teacher_notes         text        NOT NULL DEFAULT '' CHECK (length(teacher_notes) <= 4000),
    rubric_id             bigint      NOT NULL REFERENCES assessment_rubrics(id),
    origin                text        NOT NULL CHECK (origin IN ('maple', 'school')),
    institution_id        bigint      REFERENCES institutions_institution(id) ON DELETE CASCADE,
    allow_revision        boolean     NOT NULL DEFAULT true,
    due_at                timestamptz,
    status                text        NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'archived')),
    created_by            bigint      REFERENCES accounts_user(id) ON DELETE SET NULL,
    created_at            timestamptz NOT NULL DEFAULT now(),
    updated_at            timestamptz NOT NULL DEFAULT now(),
    published_at          timestamptz,
    CHECK ((origin = 'school') = (institution_id IS NOT NULL)),
    CHECK (status <> 'published' OR published_at IS NOT NULL)
);
CREATE INDEX learning_activities_class_subject ON learning_activities (class_level_id, subject_id) WHERE status = 'published';
CREATE INDEX learning_activities_institution ON learning_activities (institution_id) WHERE institution_id IS NOT NULL;

CREATE TABLE learning_activity_topics (
    activity_id bigint NOT NULL REFERENCES learning_activities(id) ON DELETE CASCADE,
    topic_id    bigint NOT NULL REFERENCES curriculum_topic(id) ON DELETE CASCADE,
    PRIMARY KEY (activity_id, topic_id)
);
CREATE TABLE learning_activity_competencies (
    activity_id   bigint NOT NULL REFERENCES learning_activities(id) ON DELETE CASCADE,
    competency_id bigint NOT NULL REFERENCES curriculum_topiccompetency(id) ON DELETE CASCADE,
    PRIMARY KEY (activity_id, competency_id)
);
-- Generic skills and cross-cutting issues only: values are never assessed.
CREATE TABLE learning_activity_elements (
    activity_id bigint NOT NULL REFERENCES learning_activities(id) ON DELETE CASCADE,
    element_id  bigint NOT NULL REFERENCES curriculum_framework_elements(id) ON DELETE CASCADE,
    PRIMARY KEY (activity_id, element_id)
);

-- A learner's work on an activity. Evidence is {kind: {"text": …}} for the activity's kinds (photos come when uploads
-- can be signed here); self_assessment is {criterion id: level}, the learner's own view, never evidence.
CREATE TABLE activity_attempts (
    id              bigserial PRIMARY KEY,
    activity_id     bigint      NOT NULL REFERENCES learning_activities(id) ON DELETE CASCADE,
    learner_id      bigint      NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    status          text        NOT NULL DEFAULT 'in_progress' CHECK (status IN ('in_progress', 'submitted', 'returned', 'assessed')),
    plan            text        NOT NULL DEFAULT '' CHECK (length(plan) <= 4000),
    response        text        NOT NULL DEFAULT '' CHECK (length(response) <= 20000),
    evidence        jsonb       NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(evidence) = 'object'),
    self_assessment jsonb       NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(self_assessment) = 'object'),
    reflection      text        NOT NULL DEFAULT '' CHECK (length(reflection) <= 4000),
    submissions     integer     NOT NULL DEFAULT 0,
    started_at      timestamptz NOT NULL DEFAULT now(),
    saved_at        timestamptz NOT NULL DEFAULT now(),
    submitted_at    timestamptz,
    UNIQUE (activity_id, learner_id),
    CHECK (status = 'in_progress' OR submitted_at IS NOT NULL)
);
CREATE INDEX activity_attempts_learner ON activity_attempts (learner_id);
CREATE INDEX activity_attempts_waiting ON activity_attempts (submitted_at) WHERE status = 'submitted';

-- Every assessment a teacher makes of an attempt, kept: returned for improvement, or assessed.
CREATE TABLE activity_assessments (
    id          bigserial PRIMARY KEY,
    attempt_id  bigint      NOT NULL REFERENCES activity_attempts(id) ON DELETE CASCADE,
    assessor_id bigint      REFERENCES accounts_user(id) ON DELETE SET NULL,
    outcome     text        NOT NULL CHECK (outcome IN ('assessed', 'returned')),
    feedback    text        NOT NULL DEFAULT '' CHECK (length(feedback) <= 5000),
    assessed_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX activity_assessments_attempt ON activity_assessments (attempt_id, assessed_at DESC);

CREATE TABLE activity_assessment_criteria (
    assessment_id bigint   NOT NULL REFERENCES activity_assessments(id) ON DELETE CASCADE,
    criterion_id  bigint   NOT NULL REFERENCES assessment_rubric_criteria(id) ON DELETE CASCADE,
    level         text     NOT NULL CHECK (level IN ('further_practice', 'developing', 'demonstrating')),
    marks         smallint CHECK (marks IS NULL OR marks BETWEEN 0 AND 100),
    comment       text     NOT NULL DEFAULT '' CHECK (length(comment) <= 1000),
    PRIMARY KEY (assessment_id, criterion_id)
);

-- Competency evidence: a teacher's level for a criterion that assesses an outcome (§36). Phase 7 reports it.
CREATE TABLE competency_evidence (
    id            bigserial PRIMARY KEY,
    learner_id    bigint      NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    competency_id bigint      NOT NULL REFERENCES curriculum_topiccompetency(id) ON DELETE CASCADE,
    level         text        NOT NULL CHECK (level IN ('further_practice', 'developing', 'demonstrating')),
    source_kind   text        NOT NULL CHECK (source_kind IN ('activity_of_integration')),
    source_id     bigint      NOT NULL,
    verified_by   bigint      REFERENCES accounts_user(id) ON DELETE SET NULL,
    recorded_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX competency_evidence_learner ON competency_evidence (learner_id, competency_id, recorded_at DESC);

-- +goose Down
DROP TABLE competency_evidence;
DROP TABLE activity_assessment_criteria;
DROP TABLE activity_assessments;
DROP TABLE activity_attempts;
DROP TABLE learning_activity_elements;
DROP TABLE learning_activity_competencies;
DROP TABLE learning_activity_topics;
DROP TABLE learning_activities;
DROP TABLE assessment_rubric_criteria;
DROP TABLE assessment_rubrics;
