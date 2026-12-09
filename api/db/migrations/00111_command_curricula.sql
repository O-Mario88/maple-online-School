-- +goose Up
-- Maple Command's Global Curriculum & Living Past-Paper Master Taxonomies. A framework is a shared curriculum
-- template (UNEB, KCSE, WAEC, ...) that schools and teachers clone from; a new one starts as a draft until it is
-- first published. Its subjects carry the grades they cover and what Maple holds for them. Each published version
-- is kept, and so is every school's own copy (a clone) of a template.

CREATE TABLE command_curriculum_frameworks (
    id          bigint      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    code        text        NOT NULL UNIQUE CHECK (code ~ '^[a-z][a-z0-9-]{0,30}$'),
    short       text        NOT NULL CHECK (length(short) BETWEEN 1 AND 40),
    name        text        NOT NULL CHECK (length(name) BETWEEN 1 AND 160),
    board       text        NOT NULL DEFAULT '' CHECK (length(board) <= 200),
    crest_key   text        NOT NULL DEFAULT '' CHECK (length(crest_key) <= 200),
    grades      integer     NOT NULL DEFAULT 0 CHECK (grades >= 0),
    grade_range text        NOT NULL DEFAULT '' CHECK (length(grade_range) <= 60),
    -- How many schools teach from it and how many teachers use it, and the past papers Maple holds for it.
    schools     integer     NOT NULL DEFAULT 0 CHECK (schools >= 0),
    teachers    integer     NOT NULL DEFAULT 0 CHECK (teachers >= 0),
    papers      integer     NOT NULL DEFAULT 0 CHECK (papers >= 0),
    paper_years text        NOT NULL DEFAULT '' CHECK (length(paper_years) <= 60),
    region      text        NOT NULL CHECK (length(region) BETWEEN 1 AND 60),
    description text        NOT NULL DEFAULT '' CHECK (length(description) <= 2000),
    version     integer     NOT NULL DEFAULT 1 CHECK (version > 0),
    active      boolean     NOT NULL DEFAULT false,
    position    integer     NOT NULL DEFAULT 0,
    created_by  bigint      REFERENCES accounts_user(id) ON DELETE SET NULL,
    created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE command_framework_subjects (
    id           bigint      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    framework_id bigint      NOT NULL REFERENCES command_curriculum_frameworks(id) ON DELETE CASCADE,
    name         text        NOT NULL CHECK (length(name) BETWEEN 1 AND 120),
    category     text        NOT NULL CHECK (category IN ('STEM', 'Languages', 'Humanities', 'Business', 'Arts', 'Health')),
    -- The first and last grade it covers, as "P1 – S6".
    levels       text        NOT NULL CHECK (levels ~ '^[PS][1-7] – [PS][1-7]$'),
    resources    integer     NOT NULL DEFAULT 0 CHECK (resources >= 0),
    papers       integer     NOT NULL DEFAULT 0 CHECK (papers >= 0),
    about        text        NOT NULL DEFAULT '' CHECK (length(about) <= 2000),
    topics       text[]      NOT NULL DEFAULT '{}',
    -- Schools teaching it and teachers using it, where known.
    schools      integer     CHECK (schools >= 0),
    teachers     integer     CHECK (teachers >= 0),
    position     integer     NOT NULL DEFAULT 0,
    retired_at   timestamptz,
    created_by   bigint      REFERENCES accounts_user(id) ON DELETE SET NULL,
    created_at   timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX command_framework_subjects_name ON command_framework_subjects (framework_id, lower(name));

CREATE TABLE command_framework_versions (
    framework_id bigint      NOT NULL REFERENCES command_curriculum_frameworks(id) ON DELETE CASCADE,
    version      integer     NOT NULL CHECK (version > 0),
    published_on date        NOT NULL,
    published_by text        NOT NULL CHECK (length(published_by) BETWEEN 1 AND 160),
    note         text        NOT NULL CHECK (length(note) BETWEEN 1 AND 300),
    PRIMARY KEY (framework_id, version)
);

CREATE TABLE command_template_clones (
    id           bigint      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    framework_id bigint      NOT NULL REFERENCES command_curriculum_frameworks(id) ON DELETE CASCADE,
    school       text        NOT NULL CHECK (length(school) BETWEEN 1 AND 160),
    copy_name    text        NOT NULL CHECK (length(copy_name) BETWEEN 1 AND 240),
    version      integer     NOT NULL CHECK (version > 0),
    cloned_by    bigint      REFERENCES accounts_user(id) ON DELETE SET NULL,
    created_at   timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX command_template_clones_framework ON command_template_clones (framework_id, created_at DESC);

-- +goose Down
DROP TABLE command_template_clones;
DROP TABLE command_framework_versions;
DROP TABLE command_framework_subjects;
DROP TABLE command_curriculum_frameworks;
