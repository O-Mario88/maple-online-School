-- +goose Up
-- A teacher corrects a file without losing the one learners worked from. library_files stays the newest version, the one
-- an item opens; each version it replaces is kept here.
ALTER TABLE library_files ADD COLUMN version int NOT NULL DEFAULT 1 CHECK (version >= 1);
ALTER TABLE library_files ADD COLUMN what_changed text NOT NULL DEFAULT '' CHECK (char_length(what_changed) <= 500);

CREATE TABLE library_file_versions (
    item_id      uuid        NOT NULL REFERENCES resources_contentitem (id) ON DELETE CASCADE,
    version      int         NOT NULL CHECK (version >= 1),
    content_type text        NOT NULL,
    size_bytes   int         NOT NULL,
    sha256       text        NOT NULL,
    storage_key  text        NOT NULL,
    uploaded_by  bigint      NOT NULL REFERENCES accounts_user (id),
    file_name    text        NOT NULL,
    page_count   int,
    what_changed text        NOT NULL,
    created_at   timestamptz NOT NULL,
    PRIMARY KEY (item_id, version)
);
CREATE INDEX library_file_versions_uploader ON library_file_versions (uploaded_by);

-- Which version a piece of work opened from when. A learner who has handed in keeps the one it opened then. Work with
-- no row opens the newest.
CREATE TABLE library_work_versions (
    item_id       uuid        NOT NULL REFERENCES resources_contentitem (id) ON DELETE CASCADE,
    assessment_id bigint      NOT NULL REFERENCES assessments_assessment (id) ON DELETE CASCADE,
    from_at       timestamptz NOT NULL,
    version       int         NOT NULL,
    PRIMARY KEY (item_id, assessment_id, from_at)
);
CREATE INDEX library_work_versions_work ON library_work_versions (assessment_id);

-- Finds the work that gives learners an item.
CREATE INDEX assessments_assessment_attachments ON assessments_assessment USING gin ((builder_config -> 'attachments') jsonb_path_ops);

-- +goose StatementBegin
-- The version of an item that a piece of work opens for somebody who last handed it in at that time, or now.
CREATE FUNCTION library_work_version(item uuid, work bigint, at timestamptz) RETURNS int LANGUAGE sql STABLE AS $$
    SELECT COALESCE(
        (SELECT w.version FROM library_work_versions w WHERE w.item_id = item AND w.assessment_id = work AND w.from_at <= at
         ORDER BY w.from_at DESC LIMIT 1),
        (SELECT f.version FROM library_files f WHERE f.item_id = item))
$$;
-- +goose StatementEnd

-- +goose Down
DROP FUNCTION library_work_version(uuid, bigint, timestamptz);
DROP INDEX assessments_assessment_attachments;
DROP TABLE library_work_versions;
DROP TABLE library_file_versions;
ALTER TABLE library_files DROP COLUMN what_changed;
ALTER TABLE library_files DROP COLUMN version;
