-- +goose Up
-- Voice notes and files a teacher sends with their private feedback on a learner's answer (Q&A with
-- Learners). Uploads may now be voice notes (MP4/AAC, WebM, MP3 or Ogg audio) and PDFs as well as
-- images; whoever reads an upload still checks it is the kind they expect.
ALTER TABLE media_files DROP CONSTRAINT media_files_content_type_check;
ALTER TABLE media_files ADD CONSTRAINT media_files_content_type_check CHECK (content_type IN (
    'image/jpeg', 'image/png', 'image/webp', 'audio/mp4', 'audio/webm', 'audio/mpeg', 'audio/ogg', 'application/pdf'));

CREATE TABLE net_feedback_files (
    id          bigserial   PRIMARY KEY,
    answer_id   bigint      NOT NULL REFERENCES net_answers(id) ON DELETE CASCADE,
    media_id    uuid        NOT NULL REFERENCES media_files(id),
    kind        text        NOT NULL CHECK (kind IN ('voice', 'file')),
    name        text        NOT NULL DEFAULT '' CHECK (length(name) <= 200),
    duration_ms int         CHECK (duration_ms BETWEEN 0 AND 600000),
    position    smallint    NOT NULL CHECK (position BETWEEN 0 AND 3),
    created_at  timestamptz NOT NULL DEFAULT now(),
    UNIQUE (answer_id, position)
);
CREATE INDEX net_feedback_files_media ON net_feedback_files (media_id);

-- +goose Down
DROP TABLE net_feedback_files;
DELETE FROM media_files WHERE content_type NOT LIKE 'image/%';
ALTER TABLE media_files DROP CONSTRAINT media_files_content_type_check;
ALTER TABLE media_files ADD CONSTRAINT media_files_content_type_check CHECK (content_type IN ('image/jpeg', 'image/png', 'image/webp'));
