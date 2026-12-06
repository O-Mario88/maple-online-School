-- +goose Up
-- Schemes of work and lesson plans (docs/curriculum-cbc.md phase 6d; specification §47–48). A teacher plans a term's
-- teaching of one class and subject week by week from the verified curriculum; the school's headteacher, deputy or
-- director of studies approves the scheme, and lessons are then planned from its weeks. Maple holds no official
-- timings, so a scheme is always the school's own plan, never an official national scheme of work.

-- A scheme: one per author, term, class and subject. Its status is draft until submitted, then approved or returned
-- with a note (changes_requested). The last review is kept on it: who decided, when, what and the note.
CREATE TABLE schemes_of_work (
    id                    bigserial   PRIMARY KEY,
    institution_id        bigint      NOT NULL REFERENCES institutions_institution (id) ON DELETE CASCADE,
    term_id               bigint      NOT NULL REFERENCES scheduling_academicterm (id) ON DELETE CASCADE,
    class_level_id        bigint      NOT NULL REFERENCES curriculum_classlevel (id) ON DELETE CASCADE,
    subject_id            bigint      NOT NULL REFERENCES curriculum_subject (id) ON DELETE CASCADE,
    author_id             bigint      NOT NULL REFERENCES accounts_user (id) ON DELETE CASCADE,
    curriculum_version_id bigint      REFERENCES curriculum_curriculumversion (id) ON DELETE SET NULL,
    status                text        NOT NULL DEFAULT 'draft'
                          CHECK (status IN ('draft', 'submitted', 'approved', 'changes_requested')),
    submitted_at          timestamptz,
    review_decision       text        CHECK (review_decision IN ('approve', 'request_changes')),
    reviewed_by           bigint      REFERENCES accounts_user (id) ON DELETE SET NULL,
    reviewed_at           timestamptz,
    review_note           text        NOT NULL DEFAULT '' CHECK (char_length(review_note) <= 1000),
    created_at            timestamptz NOT NULL DEFAULT now(),
    updated_at            timestamptz NOT NULL DEFAULT now(),
    UNIQUE (author_id, term_id, class_level_id, subject_id),
    CHECK (review_decision IS DISTINCT FROM 'request_changes' OR review_note <> '')
);

CREATE INDEX schemes_of_work_school ON schemes_of_work (institution_id, status);

-- A scheme's weeks: an official topic of the class and subject, or a supplementary topic the teacher names (never
-- both), with what the week teaches, how and in how many 40-minute periods, and the teacher's reflection after it.
CREATE TABLE scheme_entries (
    id                  bigserial PRIMARY KEY,
    scheme_id           bigint    NOT NULL REFERENCES schemes_of_work (id) ON DELETE CASCADE,
    position            integer   NOT NULL,
    week                integer   NOT NULL CHECK (week BETWEEN 1 AND 20),
    topic_id            bigint    REFERENCES curriculum_topic (id) ON DELETE RESTRICT,
    supplementary_topic text      NOT NULL DEFAULT '' CHECK (char_length(supplementary_topic) <= 120),
    subtopic            text      NOT NULL DEFAULT '' CHECK (char_length(subtopic) <= 200),
    competency          text      NOT NULL DEFAULT '' CHECK (char_length(competency) <= 1000),
    learning_activities text      NOT NULL DEFAULT '' CHECK (char_length(learning_activities) <= 2000),
    teaching_resources  text      NOT NULL DEFAULT '' CHECK (char_length(teaching_resources) <= 1000),
    assessment_methods  text      NOT NULL DEFAULT '' CHECK (char_length(assessment_methods) <= 1000),
    periods             integer   CHECK (periods BETWEEN 0 AND 40),
    reflection          text      NOT NULL DEFAULT '' CHECK (char_length(reflection) <= 2000),
    CHECK ((topic_id IS NULL) <> (supplementary_topic = ''))
);

CREATE INDEX scheme_entries_scheme ON scheme_entries (scheme_id, week, position);

-- The topic's learning outcomes a week covers.
CREATE TABLE scheme_entry_outcomes (
    entry_id      bigint NOT NULL REFERENCES scheme_entries (id) ON DELETE CASCADE,
    competency_id bigint NOT NULL REFERENCES curriculum_topiccompetency (id) ON DELETE CASCADE,
    PRIMARY KEY (entry_id, competency_id)
);

-- The generic skills and cross-cutting issues a week develops.
CREATE TABLE scheme_entry_elements (
    entry_id   bigint NOT NULL REFERENCES scheme_entries (id) ON DELETE CASCADE,
    element_id bigint NOT NULL REFERENCES curriculum_framework_elements (id) ON DELETE CASCADE,
    PRIMARY KEY (entry_id, element_id)
);

-- A lesson planned from a week of an approved scheme. Every part is optional but the title; strategies are any of
-- the learner-centred strategies the app offers.
CREATE TABLE lesson_plans (
    id             bigserial   PRIMARY KEY,
    entry_id       bigint      NOT NULL REFERENCES scheme_entries (id) ON DELETE CASCADE,
    title          text        NOT NULL CHECK (char_length(title) BETWEEN 1 AND 200),
    strategies     text[]      NOT NULL DEFAULT '{}',
    minutes        integer     CHECK (minutes BETWEEN 1 AND 240),
    prior_learning text        NOT NULL DEFAULT '' CHECK (char_length(prior_learning) <= 2000),
    introduction   text        NOT NULL DEFAULT '' CHECK (char_length(introduction) <= 2000),
    activities     text        NOT NULL DEFAULT '' CHECK (char_length(activities) <= 4000),
    facilitation   text        NOT NULL DEFAULT '' CHECK (char_length(facilitation) <= 2000),
    application    text        NOT NULL DEFAULT '' CHECK (char_length(application) <= 2000),
    assessment     text        NOT NULL DEFAULT '' CHECK (char_length(assessment) <= 2000),
    reflection     text        NOT NULL DEFAULT '' CHECK (char_length(reflection) <= 2000),
    follow_up      text        NOT NULL DEFAULT '' CHECK (char_length(follow_up) <= 2000),
    created_at     timestamptz NOT NULL DEFAULT now(),
    updated_at     timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX lesson_plans_entry ON lesson_plans (entry_id);

-- The week's outcomes a lesson addresses (a subset of the week's).
CREATE TABLE lesson_plan_outcomes (
    plan_id       bigint NOT NULL REFERENCES lesson_plans (id) ON DELETE CASCADE,
    competency_id bigint NOT NULL REFERENCES curriculum_topiccompetency (id) ON DELETE CASCADE,
    PRIMARY KEY (plan_id, competency_id)
);

-- What learners use in the lesson: a library item, an Activity of Integration, project or practical, or an exercise.
CREATE TABLE lesson_plan_resources (
    plan_id     bigint  NOT NULL REFERENCES lesson_plans (id) ON DELETE CASCADE,
    position    integer NOT NULL,
    kind        text    NOT NULL CHECK (kind IN ('library_item', 'activity', 'exercise')),
    item_id     uuid    REFERENCES resources_contentitem (id) ON DELETE CASCADE,
    activity_id bigint  REFERENCES learning_activities (id) ON DELETE CASCADE,
    exercise_id bigint  REFERENCES exercises (id) ON DELETE CASCADE,
    PRIMARY KEY (plan_id, position),
    CHECK ((kind = 'library_item') = (item_id IS NOT NULL)
       AND (kind = 'activity') = (activity_id IS NOT NULL)
       AND (kind = 'exercise') = (exercise_id IS NOT NULL))
);

-- +goose Down
DROP TABLE lesson_plan_resources;
DROP TABLE lesson_plan_outcomes;
DROP TABLE lesson_plans;
DROP TABLE scheme_entry_elements;
DROP TABLE scheme_entry_outcomes;
DROP TABLE scheme_entries;
DROP TABLE schemes_of_work;
