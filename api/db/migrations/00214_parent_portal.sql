-- +goose Up
-- Parent Portal: Settings (preferences, co-guardians, child display metadata)
-- and Academics (per-child term subject scores, homework, grades, annotated feedback,
-- teacher notes, and published report cards).

CREATE TABLE IF NOT EXISTS parent_portal_preferences (
    user_id              BIGINT PRIMARY KEY REFERENCES accounts_user(id) ON DELETE CASCADE,
    display_name         TEXT NOT NULL DEFAULT '',
    avatar_asset         TEXT NOT NULL DEFAULT '',
    allow_photos         BOOLEAN NOT NULL DEFAULT TRUE,
    allow_names          BOOLEAN NOT NULL DEFAULT TRUE,
    allow_contact        BOOLEAN NOT NULL DEFAULT TRUE,
    digest_enabled       BOOLEAN NOT NULL DEFAULT TRUE,
    whatsapp_phone       TEXT NOT NULL DEFAULT '',
    digest_schedule_note TEXT NOT NULL DEFAULT 'Weekly digest will be sent every Sunday at 7:00 PM.',
    alert_announcements  BOOLEAN NOT NULL DEFAULT TRUE,
    alert_reminders      BOOLEAN NOT NULL DEFAULT TRUE,
    alert_grades         BOOLEAN NOT NULL DEFAULT TRUE,
    alert_messages       BOOLEAN NOT NULL DEFAULT TRUE,
    updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS parent_portal_guardians (
    id             BIGSERIAL PRIMARY KEY,
    parent_user_id BIGINT NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    name           TEXT NOT NULL,
    role_label     TEXT NOT NULL,
    contact        TEXT NOT NULL DEFAULT '',
    access_level   TEXT NOT NULL DEFAULT 'View Only' CHECK (access_level IN ('Full Access', 'View Only')),
    verified       BOOLEAN NOT NULL DEFAULT FALSE,
    avatar_asset   TEXT NOT NULL DEFAULT '',
    sort_order     INT NOT NULL DEFAULT 0,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (parent_user_id, name)
);

CREATE INDEX IF NOT EXISTS parent_portal_guardians_parent_idx
    ON parent_portal_guardians (parent_user_id, sort_order, id);

CREATE TABLE IF NOT EXISTS parent_portal_children (
    id              BIGSERIAL PRIMARY KEY,
    parent_user_id  BIGINT NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    child_key       TEXT NOT NULL,
    student_user_id BIGINT REFERENCES accounts_user(id) ON DELETE SET NULL,
    display_name    TEXT NOT NULL,
    level_label     TEXT NOT NULL DEFAULT '',
    school_name     TEXT NOT NULL DEFAULT '',
    avatar_asset    TEXT NOT NULL DEFAULT '',
    active_term     TEXT NOT NULL DEFAULT 'Term 2, 2026',
    sort_order      INT NOT NULL DEFAULT 0,
    UNIQUE (parent_user_id, child_key)
);

CREATE INDEX IF NOT EXISTS parent_portal_children_parent_idx
    ON parent_portal_children (parent_user_id, sort_order, id);

CREATE TABLE IF NOT EXISTS parent_child_subject_scores (
    id             BIGSERIAL PRIMARY KEY,
    parent_user_id BIGINT NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    child_key      TEXT NOT NULL,
    term_label     TEXT NOT NULL,
    subject        TEXT NOT NULL,
    score          INT NOT NULL CHECK (score BETWEEN 0 AND 100),
    delta          INT NOT NULL DEFAULT 0,
    tone           TEXT NOT NULL DEFAULT 'blue',
    icon           TEXT NOT NULL DEFAULT 'book',
    sort_order     INT NOT NULL DEFAULT 0,
    UNIQUE (parent_user_id, child_key, term_label, subject)
);

CREATE TABLE IF NOT EXISTS parent_child_homework (
    id             BIGSERIAL PRIMARY KEY,
    parent_user_id BIGINT NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    child_key      TEXT NOT NULL,
    term_label     TEXT NOT NULL,
    title          TEXT NOT NULL,
    topic          TEXT NOT NULL DEFAULT '',
    subject        TEXT NOT NULL,
    due_label      TEXT NOT NULL,
    date_label     TEXT NOT NULL,
    status         TEXT NOT NULL DEFAULT 'Upcoming' CHECK (status IN ('Due Today', 'Upcoming')),
    tone           TEXT NOT NULL DEFAULT 'blue',
    icon           TEXT NOT NULL DEFAULT 'doc',
    sort_order     INT NOT NULL DEFAULT 0,
    UNIQUE (parent_user_id, child_key, term_label, title)
);

CREATE TABLE IF NOT EXISTS parent_child_grades (
    id                   BIGSERIAL PRIMARY KEY,
    parent_user_id       BIGINT NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    child_key            TEXT NOT NULL,
    term_label           TEXT NOT NULL,
    assessment           TEXT NOT NULL,
    title                TEXT NOT NULL,
    topic                TEXT NOT NULL DEFAULT '',
    subject              TEXT NOT NULL,
    score                INT NOT NULL CHECK (score BETWEEN 0 AND 100),
    grade                TEXT NOT NULL,
    date_label           TEXT NOT NULL,
    tone                 TEXT NOT NULL DEFAULT 'blue',
    icon                 TEXT NOT NULL DEFAULT 'doc',
    feedback_status      TEXT NOT NULL DEFAULT 'Graded',
    feedback_duration    TEXT NOT NULL DEFAULT '',
    feedback_text        TEXT NOT NULL DEFAULT '',
    feedback_paper_asset TEXT NOT NULL DEFAULT '',
    is_featured_feedback BOOLEAN NOT NULL DEFAULT FALSE,
    sort_order           INT NOT NULL DEFAULT 0,
    UNIQUE (parent_user_id, child_key, term_label, assessment)
);

CREATE TABLE IF NOT EXISTS parent_child_teacher_notes (
    id             BIGSERIAL PRIMARY KEY,
    parent_user_id BIGINT NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    child_key      TEXT NOT NULL,
    term_label     TEXT NOT NULL,
    teacher_name   TEXT NOT NULL,
    teacher_role   TEXT NOT NULL,
    avatar_asset   TEXT NOT NULL DEFAULT '',
    duration       TEXT NOT NULL DEFAULT '0:20',
    body           TEXT NOT NULL,
    date_label     TEXT NOT NULL,
    sort_order     INT NOT NULL DEFAULT 0,
    UNIQUE (parent_user_id, child_key, term_label, teacher_name, date_label)
);

CREATE TABLE IF NOT EXISTS parent_child_report_cards (
    id             BIGSERIAL PRIMARY KEY,
    parent_user_id BIGINT NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    child_key      TEXT NOT NULL,
    term_label     TEXT NOT NULL,
    title          TEXT NOT NULL,
    academic_year  TEXT NOT NULL DEFAULT '',
    status         TEXT NOT NULL DEFAULT 'Published',
    published_date TEXT NOT NULL DEFAULT '',
    file_size      TEXT NOT NULL DEFAULT '1.8 MB',
    is_current     BOOLEAN NOT NULL DEFAULT FALSE,
    sort_order     INT NOT NULL DEFAULT 0,
    UNIQUE (parent_user_id, child_key, term_label, title)
);

-- +goose Down
DROP TABLE IF EXISTS parent_child_report_cards;
DROP TABLE IF EXISTS parent_child_teacher_notes;
DROP TABLE IF EXISTS parent_child_grades;
DROP TABLE IF EXISTS parent_child_homework;
DROP TABLE IF EXISTS parent_child_subject_scores;
DROP TABLE IF EXISTS parent_portal_children;
DROP TABLE IF EXISTS parent_portal_guardians;
DROP TABLE IF EXISTS parent_portal_preferences;
