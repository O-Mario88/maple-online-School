-- +goose Up
-- Academic Structure (Edwin's design of 23 Dec 2026 for /admin/academics): what a school's leaders set up once and
-- every other school page reads. Each table belongs to one school; the Go API checks the leader's role and school.

-- A. Campuses. The school's own sites; one is the main campus.
CREATE TABLE school_campuses (
    id             bigint      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    institution_id bigint      NOT NULL REFERENCES institutions_institution (id) ON DELETE CASCADE,
    name           text        NOT NULL CHECK (btrim(name) <> '' AND length(name) <= 80),
    district       text        NOT NULL DEFAULT '' CHECK (length(district) <= 80),
    school_type    text        NOT NULL DEFAULT 'combined' CHECK (school_type IN ('primary', 'secondary', 'combined')),
    boarding       text        NOT NULL DEFAULT 'day' CHECK (boarding IN ('day', 'boarding', 'day_boarding')),
    is_main        boolean     NOT NULL DEFAULT false,
    is_active      boolean     NOT NULL DEFAULT true,
    created_at     timestamptz NOT NULL DEFAULT now(),
    UNIQUE (institution_id, name)
);
CREATE UNIQUE INDEX school_campuses_one_main ON school_campuses (institution_id) WHERE is_main;

-- B. Academic years. A school has at most one current year. Making another year current changes nothing in the
-- terms, report cards or ledger periods of the years before it.
CREATE TABLE school_academic_years (
    id             bigint      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    institution_id bigint      NOT NULL REFERENCES institutions_institution (id) ON DELETE CASCADE,
    name           text        NOT NULL CHECK (btrim(name) <> '' AND length(name) <= 40),
    start_date     date        NOT NULL,
    end_date       date        NOT NULL,
    is_current     boolean     NOT NULL DEFAULT false,
    created_at     timestamptz NOT NULL DEFAULT now(),
    CHECK (end_date > start_date),
    UNIQUE (institution_id, name)
);
CREATE UNIQUE INDEX school_academic_years_one_current ON school_academic_years (institution_id) WHERE is_current;

-- C. Terms keep their table; each now belongs to a year, and carries its holiday breaks.
ALTER TABLE scheduling_academicterm ADD COLUMN academic_year_id bigint REFERENCES school_academic_years (id) ON DELETE SET NULL;
CREATE INDEX scheduling_academicterm_year ON scheduling_academicterm (academic_year_id);

CREATE TABLE school_term_breaks (
    id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    term_id    bigint NOT NULL REFERENCES scheduling_academicterm (id) ON DELETE CASCADE,
    name       text   NOT NULL CHECK (btrim(name) <> '' AND length(name) <= 80),
    start_date date   NOT NULL,
    end_date   date   NOT NULL,
    CHECK (end_date >= start_date)
);
CREATE INDEX school_term_breaks_term ON school_term_breaks (term_id);

-- The years a school already has, from the terms it already keeps: one per calendar year a term starts in, current
-- where its running term is.
INSERT INTO school_academic_years (institution_id, name, start_date, end_date, is_current)
SELECT t.institution_id, extract(year FROM t.start_date)::int::text, min(t.start_date), max(t.end_date), false
FROM scheduling_academicterm t
GROUP BY t.institution_id, extract(year FROM t.start_date);

UPDATE scheduling_academicterm t SET academic_year_id = y.id
FROM school_academic_years y
WHERE y.institution_id = t.institution_id AND y.name = extract(year FROM t.start_date)::int::text;

UPDATE school_academic_years y SET is_current = true
WHERE y.id = (SELECT t.academic_year_id FROM scheduling_academicterm t
              WHERE t.institution_id = y.institution_id AND t.academic_year_id IS NOT NULL
              ORDER BY t.is_active DESC, t.start_date DESC LIMIT 1);

-- D. Grade streams. A stream is a class that is a learner's form (P4 A, S3 East, S5 PCM), not a subject class: its
-- teacher is the class teacher. It may have a seat capacity, a campus and, in the senior classes, a pathway.
ALTER TABLE classes_class
    ADD COLUMN is_stream boolean NOT NULL DEFAULT false,
    ADD COLUMN capacity  integer CHECK (capacity BETWEEN 1 AND 1000),
    ADD COLUMN campus_id bigint REFERENCES school_campuses (id) ON DELETE SET NULL,
    ADD COLUMN pathway   text NOT NULL DEFAULT '' CHECK (length(pathway) <= 60);
CREATE INDEX classes_class_streams ON classes_class (institution_id) WHERE is_stream;

-- E. Subjects. The curriculum says which subjects a class takes and which are compulsory; the school chooses its
-- electives (migration 00062). Here the school keeps what is its own: the name, code and department it uses for a
-- subject, and per class the weekly periods and whether it requires an elective of all its learners.
CREATE TABLE school_subject_settings (
    institution_id bigint NOT NULL REFERENCES institutions_institution (id) ON DELETE CASCADE,
    subject_id     bigint NOT NULL REFERENCES curriculum_subject (id) ON DELETE CASCADE,
    display_name   text   NOT NULL DEFAULT '' CHECK (length(display_name) <= 80),
    code           text   NOT NULL DEFAULT '' CHECK (length(code) <= 16),
    department     text   NOT NULL DEFAULT '' CHECK (department IN ('', 'sciences', 'languages', 'humanities', 'technology', 'applied')),
    PRIMARY KEY (institution_id, subject_id)
);

CREATE TABLE school_subject_periods (
    institution_id bigint   NOT NULL REFERENCES institutions_institution (id) ON DELETE CASCADE,
    class_level_id bigint   NOT NULL REFERENCES curriculum_classlevel (id),
    subject_id     bigint   NOT NULL REFERENCES curriculum_subject (id) ON DELETE CASCADE,
    periods        smallint NOT NULL DEFAULT 0 CHECK (periods BETWEEN 0 AND 40),
    required       boolean  NOT NULL DEFAULT false,
    PRIMARY KEY (institution_id, class_level_id, subject_id)
);

-- F. Grading scales. The school's own scales, one in use per education level. pass_mark is the ordinary pass mark;
-- Maple's mastery threshold is a separate rule and is never stored here.
CREATE TABLE school_grading_scales (
    id                 bigint      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    institution_id     bigint      NOT NULL REFERENCES institutions_institution (id) ON DELETE CASCADE,
    education_level_id bigint      REFERENCES curriculum_educationlevel (id),
    name               text        NOT NULL CHECK (btrim(name) <> '' AND length(name) <= 80),
    kind               text        NOT NULL CHECK (kind IN ('percentage', 'divisions', 'letters', 'descriptors')),
    pass_mark          smallint    NOT NULL DEFAULT 50 CHECK (pass_mark BETWEEN 0 AND 100),
    is_active          boolean     NOT NULL DEFAULT true,
    created_at         timestamptz NOT NULL DEFAULT now(),
    UNIQUE (institution_id, name)
);
CREATE UNIQUE INDEX school_grading_scales_one_in_use ON school_grading_scales (institution_id, education_level_id) WHERE is_active;

CREATE TABLE school_grading_bands (
    id         bigint   GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    scale_id   bigint   NOT NULL REFERENCES school_grading_scales (id) ON DELETE CASCADE,
    position   smallint NOT NULL,
    label      text     NOT NULL CHECK (btrim(label) <> '' AND length(label) <= 12),
    min_score  smallint NOT NULL CHECK (min_score BETWEEN 0 AND 100),
    max_score  smallint NOT NULL CHECK (max_score BETWEEN 0 AND 100),
    descriptor text     NOT NULL DEFAULT '' CHECK (length(descriptor) <= 60),
    CHECK (max_score >= min_score),
    UNIQUE (scale_id, position)
);

-- G. Competency frameworks. The rubric frameworks the school marks competency work on. source says whose it is:
-- 'ncdc' follows the official curriculum, 'maple' is Maple's own adaptation (as for primary), 'school' is the
-- school's own; the three are never shown as one another. used_for names the work it is marked on.
CREATE TABLE school_competency_frameworks (
    id                 bigint      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    institution_id     bigint      NOT NULL REFERENCES institutions_institution (id) ON DELETE CASCADE,
    education_level_id bigint      REFERENCES curriculum_educationlevel (id),
    name               text        NOT NULL CHECK (btrim(name) <> '' AND length(name) <= 80),
    source             text        NOT NULL DEFAULT 'school' CHECK (source IN ('ncdc', 'maple', 'school')),
    levels             text[]      NOT NULL DEFAULT '{}',
    used_for           text[]      NOT NULL DEFAULT '{}' CHECK (used_for <@ ARRAY['activity_of_integration', 'practical', 'project', 'exercise']),
    is_active          boolean     NOT NULL DEFAULT true,
    created_at         timestamptz NOT NULL DEFAULT now(),
    UNIQUE (institution_id, name)
);

CREATE TABLE school_competency_areas (
    id           bigint   GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    framework_id bigint   NOT NULL REFERENCES school_competency_frameworks (id) ON DELETE CASCADE,
    position     smallint NOT NULL,
    name         text     NOT NULL CHECK (btrim(name) <> '' AND length(name) <= 60),
    description  text     NOT NULL DEFAULT '' CHECK (length(description) <= 300),
    UNIQUE (framework_id, position)
);

-- +goose Down
DROP TABLE school_competency_areas;
DROP TABLE school_competency_frameworks;
DROP TABLE school_grading_bands;
DROP TABLE school_grading_scales;
DROP TABLE school_subject_periods;
DROP TABLE school_subject_settings;
ALTER TABLE classes_class DROP COLUMN pathway, DROP COLUMN campus_id, DROP COLUMN capacity, DROP COLUMN is_stream;
DROP TABLE school_term_breaks;
ALTER TABLE scheduling_academicterm DROP COLUMN academic_year_id;
DROP TABLE school_academic_years;
DROP TABLE school_campuses;
