-- +goose Up
-- What a family's weekly digest shows besides the records (Edwin, 18 Dec 2026): a teacher's voice note to the
-- family about their child's week, and the photos a teacher posts of their class with a caption. The digest shows
-- the week's newest voice note to the child and the newest photos from the child's classes. Both are the teacher's
-- own uploads (media_files); the transcript is what the teacher typed or said, shown under the player.
CREATE TABLE digest_voice_notes (
    id          bigserial   PRIMARY KEY,
    teacher_id  bigint      NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    learner_id  bigint      NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    week_start  date        NOT NULL CHECK (extract(isodow FROM week_start) = 1),
    media_id    uuid        NOT NULL REFERENCES media_files(id),
    duration_ms int         NOT NULL CHECK (duration_ms BETWEEN 1 AND 180000),
    transcript  text        NOT NULL DEFAULT '' CHECK (length(transcript) <= 1000),
    created_at  timestamptz NOT NULL DEFAULT now(),
    UNIQUE (teacher_id, learner_id, week_start)
);
CREATE INDEX digest_voice_notes_learner ON digest_voice_notes (learner_id, week_start);

CREATE TABLE class_photos (
    id         bigserial   PRIMARY KEY,
    class_id   bigint      NOT NULL REFERENCES classes_class(id) ON DELETE CASCADE,
    teacher_id bigint      NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    media_id   uuid        NOT NULL REFERENCES media_files(id),
    caption    text        NOT NULL CHECK (length(btrim(caption)) BETWEEN 1 AND 120),
    taken_on   date        NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX class_photos_class ON class_photos (class_id, taken_on DESC);

-- +goose Down
DROP TABLE class_photos;
DROP TABLE digest_voice_notes;
