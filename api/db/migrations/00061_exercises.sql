-- +goose Up
-- Exercises (docs/curriculum-cbc.md, phase 5d; specification §26). An exercise is a short set of questions on one
-- topic and one learning outcome of a class's subject, at a difficulty, written by a school's teacher or by Maple.
-- A learner practises it as often as they like. Maple marks the questions that have one right answer; for a
-- written question the learner reads the model answer and says how close they came. The answers, the model
-- answers and the explanations reach the learner only after an attempt. Practice is never competency evidence.

CREATE TABLE exercises (
    id                    bigserial PRIMARY KEY,
    title                 text        NOT NULL CHECK (length(title) BETWEEN 1 AND 200),
    instructions          text        NOT NULL DEFAULT '' CHECK (length(instructions) <= 2000),
    curriculum_version_id bigint      NOT NULL REFERENCES curriculum_curriculumversion(id),
    class_level_id        bigint      NOT NULL REFERENCES curriculum_classlevel(id),
    subject_id            bigint      NOT NULL REFERENCES curriculum_subject(id),
    topic_id              bigint      NOT NULL REFERENCES curriculum_topic(id),
    -- Needed to publish; a draft may wait for it.
    outcome_id            bigint      REFERENCES curriculum_topiccompetency(id) ON DELETE SET NULL,
    difficulty            text        NOT NULL CHECK (difficulty IN ('foundation', 'standard', 'advanced')),
    origin                text        NOT NULL CHECK (origin IN ('maple', 'school')),
    institution_id        bigint      REFERENCES institutions_institution(id) ON DELETE CASCADE,
    status                text        NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'archived')),
    created_by            bigint      REFERENCES accounts_user(id) ON DELETE SET NULL,
    created_at            timestamptz NOT NULL DEFAULT now(),
    updated_at            timestamptz NOT NULL DEFAULT now(),
    published_at          timestamptz,
    CHECK ((origin = 'school') = (institution_id IS NOT NULL)),
    CHECK (status <> 'published' OR published_at IS NOT NULL)
);
CREATE INDEX exercises_class_subject ON exercises (class_level_id, subject_id) WHERE status = 'published';
CREATE INDEX exercises_topic ON exercises (topic_id) WHERE status = 'published';

-- A question. Its type is one of §26's, except diagram interpretation, which waits for uploads. Multiple choice,
-- short answer, calculation and matching are marked by Maple; the others are compared with the model answer.
CREATE TABLE exercise_questions (
    id           bigserial PRIMARY KEY,
    exercise_id  bigint   NOT NULL REFERENCES exercises(id) ON DELETE CASCADE,
    position     smallint NOT NULL CHECK (position BETWEEN 1 AND 20),
    type         text     NOT NULL CHECK (type IN ('multiple_choice', 'short_answer', 'calculation', 'matching', 'structured',
                              'written_explanation', 'problem_solving', 'data_interpretation', 'practical_observation')),
    prompt       text     NOT NULL CHECK (length(prompt) BETWEEN 1 AND 2000),
    -- The data, table or passage the question works from.
    stimulus     text     NOT NULL DEFAULT '' CHECK (length(stimulus) <= 4000),
    options      text[]   NOT NULL DEFAULT '{}' CHECK (cardinality(options) <= 6),
    -- The right option of a multiple choice question, counted from 0.
    answer       smallint CHECK (answer IS NULL OR (answer >= 0 AND answer < cardinality(options))),
    -- A matching question's pairs, [{"left", "right"}].
    pairs        jsonb    NOT NULL DEFAULT '[]',
    -- The answers a short answer accepts.
    accepted     text[]   NOT NULL DEFAULT '{}' CHECK (cardinality(accepted) <= 10),
    -- A calculation's answer, how far from it still counts, and its unit.
    number       double precision,
    tolerance    double precision NOT NULL DEFAULT 0 CHECK (tolerance >= 0),
    unit         text     NOT NULL DEFAULT '' CHECK (length(unit) <= 20),
    -- The expected response, which a written question is compared with.
    model_answer text     NOT NULL DEFAULT '' CHECK (length(model_answer) <= 2000),
    explanation  text     NOT NULL DEFAULT '' CHECK (length(explanation) <= 2000),
    marks        smallint NOT NULL DEFAULT 1 CHECK (marks BETWEEN 1 AND 10),
    UNIQUE (exercise_id, position)
);

-- A learner's try at an exercise. results holds each question's marks and whether Maple found it right (null for a
-- written question); self_checks the learner's word on each written question once they read the model answer.
CREATE TABLE exercise_attempts (
    id           bigserial PRIMARY KEY,
    exercise_id  bigint      NOT NULL REFERENCES exercises(id) ON DELETE CASCADE,
    learner_id   bigint      NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    answers      jsonb       NOT NULL,
    results      jsonb       NOT NULL,
    self_checks  jsonb       NOT NULL DEFAULT '{}',
    score        smallint    NOT NULL CHECK (score >= 0),
    max_score    smallint    NOT NULL CHECK (max_score > 0),
    -- True once every written question has the learner's word on it.
    checked      boolean     NOT NULL,
    submitted_at timestamptz NOT NULL DEFAULT now(),
    CHECK (score <= max_score)
);
CREATE INDEX exercise_attempts_learner ON exercise_attempts (exercise_id, learner_id, id DESC);

-- +goose Down
DROP TABLE exercise_attempts;
DROP TABLE exercise_questions;
DROP TABLE exercises;
