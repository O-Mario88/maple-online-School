-- +goose Up
-- School Admin › Smart CSV/Excel Bulk Roster Manager:
-- staging batches, individual reviewable/editable rows, and import history.

CREATE TABLE IF NOT EXISTS school_roster_batches (
    id                BIGSERIAL PRIMARY KEY,
    institution_id    BIGINT NOT NULL REFERENCES institutions_institution(id) ON DELETE CASCADE,
    audience          TEXT NOT NULL DEFAULT 'Students' CHECK (audience IN ('Students', 'Teachers', 'Parents')),
    file_name         TEXT NOT NULL,
    file_size         TEXT NOT NULL DEFAULT '12,450 KB',
    total_rows        INT NOT NULL DEFAULT 0,
    ready_offset      INT NOT NULL DEFAULT 0,
    review_offset     INT NOT NULL DEFAULT 0,
    duplicates_offset INT NOT NULL DEFAULT 0,
    missing_count     INT NOT NULL DEFAULT 0,
    status            TEXT NOT NULL DEFAULT 'Staging' CHECK (status IN ('Staging', 'Completed', 'Completed (with errors)')),
    when_label        TEXT NOT NULL DEFAULT 'Today',
    detail_label      TEXT NOT NULL DEFAULT '',
    mapping_json      JSONB NOT NULL DEFAULT '[]'::jsonb,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS school_roster_batches_inst_idx
    ON school_roster_batches (institution_id, status, id DESC);

CREATE TABLE IF NOT EXISTS school_roster_rows (
    id             BIGSERIAL PRIMARY KEY,
    batch_id       BIGINT NOT NULL REFERENCES school_roster_batches(id) ON DELETE CASCADE,
    institution_id BIGINT NOT NULL REFERENCES institutions_institution(id) ON DELETE CASCADE,
    row_num        INT NOT NULL,
    first_name     TEXT NOT NULL,
    last_name      TEXT NOT NULL,
    class_label    TEXT NOT NULL DEFAULT '',
    dob            TEXT NOT NULL DEFAULT '',
    gender         TEXT NOT NULL DEFAULT '',
    parent_phone   TEXT NOT NULL DEFAULT '',
    parent_email   TEXT NOT NULL DEFAULT '',
    status         TEXT NOT NULL DEFAULT 'Ready' CHECK (status IN ('Ready', 'Missing email', 'Duplicate', 'Imported')),
    sort_order     INT NOT NULL DEFAULT 0,
    updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS school_roster_rows_batch_idx
    ON school_roster_rows (batch_id, sort_order, id);

-- +goose Down
DROP TABLE IF EXISTS school_roster_rows;
DROP TABLE IF EXISTS school_roster_batches;
