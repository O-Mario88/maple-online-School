-- +goose Up
-- The files a learner puts with a box of an activity's page: a photographed page of their notebook or a document.
-- place is the box: what they noted down (information), a task (task:1, …) or a question of the second part
-- (part2:1, …). A photograph is kept without the details a camera adds, such as where it was taken. The bytes are
-- private to the learner and, once handed in, the teachers who assess the work.
CREATE TABLE activity_attempt_files (
    id           bigserial   PRIMARY KEY,
    attempt_id   bigint      NOT NULL REFERENCES activity_attempts(id) ON DELETE CASCADE,
    place        text        NOT NULL CHECK (place = 'information' OR place ~ '^(task|part2):[1-9][0-9]?$'),
    name         text        NOT NULL CHECK (length(name) BETWEEN 1 AND 120),
    content_type text        NOT NULL,
    bytes        bytea       NOT NULL CHECK (octet_length(bytes) BETWEEN 1 AND 15728640),
    added_at     timestamptz NOT NULL DEFAULT now(),
    -- Taken out of the work since it was handed in. A file never handed in is deleted instead.
    removed_at   timestamptz
);
CREATE INDEX activity_attempt_files_attempt ON activity_attempt_files (attempt_id, id);

-- The files each hand-in went in with, kept as the hand-in is: a file here can't be deleted on its own.
CREATE TABLE activity_submission_files (
    submission_id bigint NOT NULL REFERENCES activity_submissions(id) ON DELETE CASCADE,
    file_id       bigint NOT NULL REFERENCES activity_attempt_files(id),
    PRIMARY KEY (submission_id, file_id)
);
CREATE INDEX activity_submission_files_file ON activity_submission_files (file_id);

-- +goose Down
DROP TABLE activity_submission_files;
DROP TABLE activity_attempt_files;
