-- +goose Up
-- Parent Approvals & Attendance + Teacher Workspace Suite (7 remaining Teacher Portal modules)

CREATE TABLE IF NOT EXISTS family_booking_approvals (
    id              BIGSERIAL PRIMARY KEY,
    parent_user_id  BIGINT NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    ref_key         TEXT NOT NULL,
    item_title      TEXT NOT NULL,
    child_name      TEXT NOT NULL,
    requested_label TEXT NOT NULL DEFAULT '',
    teacher_name    TEXT NOT NULL DEFAULT '',
    verified        BOOLEAN NOT NULL DEFAULT true,
    rating_label    TEXT NOT NULL DEFAULT '',
    price_ugx       BIGINT NOT NULL DEFAULT 0,
    status          TEXT NOT NULL DEFAULT 'pending',
    payment_method  TEXT NOT NULL DEFAULT '',
    decided_at      TIMESTAMPTZ,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (parent_user_id, ref_key)
);

CREATE TABLE IF NOT EXISTS family_office_hours (
    id             BIGSERIAL PRIMARY KEY,
    parent_user_id BIGINT NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    slot_label     TEXT NOT NULL,
    teacher_name   TEXT NOT NULL,
    place_label    TEXT NOT NULL DEFAULT 'Maple Live',
    booked         BOOLEAN NOT NULL DEFAULT false,
    booked_at      TIMESTAMPTZ,
    UNIQUE (parent_user_id, slot_label, teacher_name)
);

CREATE TABLE IF NOT EXISTS family_attendance_records (
    id             BIGSERIAL PRIMARY KEY,
    parent_user_id BIGINT NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    child_key      TEXT NOT NULL,
    child_name     TEXT NOT NULL,
    day_label      TEXT NOT NULL,
    detail         TEXT NOT NULL DEFAULT '',
    status         TEXT NOT NULL DEFAULT 'present',
    sort_order     INT NOT NULL DEFAULT 0,
    UNIQUE (parent_user_id, child_key, day_label)
);

CREATE TABLE IF NOT EXISTS family_absence_excuses (
    id             BIGSERIAL PRIMARY KEY,
    parent_user_id BIGINT NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    child_key      TEXT NOT NULL,
    child_name     TEXT NOT NULL,
    reason         TEXT NOT NULL,
    note           TEXT NOT NULL DEFAULT '',
    excuse_date    DATE NOT NULL DEFAULT CURRENT_DATE,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS teacher_workspace_modules (
    id              BIGSERIAL PRIMARY KEY,
    teacher_user_id BIGINT NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    module_key      TEXT NOT NULL,
    payload_json    JSONB NOT NULL DEFAULT '{}'::jsonb,
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (teacher_user_id, module_key)
);

CREATE TABLE IF NOT EXISTS teacher_attendance_entries (
    id              BIGSERIAL PRIMARY KEY,
    teacher_user_id BIGINT NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    session_label   TEXT NOT NULL,
    learner_name    TEXT NOT NULL,
    status          TEXT NOT NULL,
    engagement      TEXT NOT NULL DEFAULT '',
    note            TEXT NOT NULL DEFAULT '',
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS teacher_course_drafts (
    id              BIGSERIAL PRIMARY KEY,
    teacher_user_id BIGINT NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    title           TEXT NOT NULL,
    subject_label   TEXT NOT NULL DEFAULT '',
    level_label     TEXT NOT NULL DEFAULT '',
    status          TEXT NOT NULL DEFAULT 'draft',
    modules_json    JSONB NOT NULL DEFAULT '[]'::jsonb,
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS teacher_host_events (
    id              BIGSERIAL PRIMARY KEY,
    teacher_user_id BIGINT NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    session_title   TEXT NOT NULL,
    event_kind      TEXT NOT NULL,
    payload_json    JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS teacher_library_collections (
    id              BIGSERIAL PRIMARY KEY,
    teacher_user_id BIGINT NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    title           TEXT NOT NULL,
    subject_label   TEXT NOT NULL DEFAULT '',
    kind            TEXT NOT NULL DEFAULT 'Lesson Notes',
    visibility      TEXT NOT NULL DEFAULT 'Private',
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS teacher_verification_submissions (
    id              BIGSERIAL PRIMARY KEY,
    teacher_user_id BIGINT NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    document_type   TEXT NOT NULL,
    file_label      TEXT NOT NULL,
    status          TEXT NOT NULL DEFAULT 'submitted',
    submitted_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS teacher_shorts_clips (
    id              BIGSERIAL PRIMARY KEY,
    teacher_user_id BIGINT NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    clip_ref        TEXT NOT NULL,
    title           TEXT NOT NULL,
    subject_label   TEXT NOT NULL DEFAULT 'Mathematics · S3 Algebra and Functions',
    source_label    TEXT NOT NULL DEFAULT '',
    moment_label    TEXT NOT NULL DEFAULT '',
    status          TEXT NOT NULL DEFAULT 'suggested',
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (teacher_user_id, clip_ref)
);

-- +goose Down
DROP TABLE IF EXISTS teacher_shorts_clips;
DROP TABLE IF EXISTS teacher_verification_submissions;
DROP TABLE IF EXISTS teacher_library_collections;
DROP TABLE IF EXISTS teacher_host_events;
DROP TABLE IF EXISTS teacher_course_drafts;
DROP TABLE IF EXISTS teacher_attendance_entries;
DROP TABLE IF EXISTS teacher_workspace_modules;
DROP TABLE IF EXISTS family_absence_excuses;
DROP TABLE IF EXISTS family_attendance_records;
DROP TABLE IF EXISTS family_office_hours;
DROP TABLE IF EXISTS family_booking_approvals;
