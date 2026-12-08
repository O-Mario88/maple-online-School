-- +goose Up
-- Teacher Mastery Heatmap & 1-Click Intervention Centre (/teach/learners).
-- Works for both independent teachers (no school membership required) and school teachers.

CREATE TABLE teacher_cohorts (
    id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    teacher_id bigint      NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    class_id   bigint      NULL REFERENCES classes_class(id) ON DELETE SET NULL,
    title      text        NOT NULL,
    term       text        NOT NULL DEFAULT 'Term 3',
    color_key  text        NOT NULL DEFAULT 'blue' CHECK (color_key IN ('blue', 'green', 'amber', 'red')),
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX teacher_cohorts_teacher_idx ON teacher_cohorts (teacher_id, created_at ASC);

CREATE TABLE teacher_cohort_competencies (
    id        bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    cohort_id bigint NOT NULL REFERENCES teacher_cohorts(id) ON DELETE CASCADE,
    slug      text   NOT NULL,
    label     text   NOT NULL,
    position  int    NOT NULL DEFAULT 0,
    UNIQUE (cohort_id, slug)
);

CREATE INDEX teacher_cohort_competencies_cohort_idx ON teacher_cohort_competencies (cohort_id, position ASC, id ASC);

CREATE TABLE teacher_cohort_students (
    cohort_id   bigint      NOT NULL REFERENCES teacher_cohorts(id) ON DELETE CASCADE,
    student_id  bigint      NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    avatar_key  text        NOT NULL DEFAULT '',
    enrolled_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (cohort_id, student_id)
);

CREATE INDEX teacher_cohort_students_student_idx ON teacher_cohort_students (student_id);

CREATE TABLE teacher_cohort_mastery (
    cohort_id     bigint      NOT NULL REFERENCES teacher_cohorts(id) ON DELETE CASCADE,
    student_id    bigint      NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    competency_id bigint      NOT NULL REFERENCES teacher_cohort_competencies(id) ON DELETE CASCADE,
    score         int         NULL CHECK (score IS NULL OR (score >= 0 AND score <= 100)),
    updated_at    timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (cohort_id, student_id, competency_id)
);

CREATE INDEX teacher_cohort_mastery_cohort_idx ON teacher_cohort_mastery (cohort_id, student_id);

CREATE TABLE teacher_learner_interventions (
    id                bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    teacher_id        bigint      NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    cohort_id         bigint      NOT NULL REFERENCES teacher_cohorts(id) ON DELETE CASCADE,
    student_id        bigint      NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    kind              text        NOT NULL CHECK (kind IN ('intervention_pack', 'parent_update', 'small_group', 'check_in')),
    summary           text        NOT NULL,
    competency_label  text        NOT NULL DEFAULT '',
    group_name        text        NOT NULL DEFAULT '',
    include_video     boolean     NOT NULL DEFAULT false,
    include_questions boolean     NOT NULL DEFAULT false,
    auto_assign       boolean     NOT NULL DEFAULT false,
    created_at        timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX teacher_learner_interventions_cohort_idx
    ON teacher_learner_interventions (cohort_id, created_at DESC);

CREATE INDEX teacher_learner_interventions_student_idx
    ON teacher_learner_interventions (student_id, created_at DESC);

-- +goose Down
DROP TABLE teacher_learner_interventions;
DROP TABLE teacher_cohort_mastery;
DROP TABLE teacher_cohort_students;
DROP TABLE teacher_cohort_competencies;
DROP TABLE teacher_cohorts;
