-- +goose Up
-- The register a teacher reviews after a live class (/teach/attendance/{session}): when each enrolled
-- learner joined and left the room, the engagement the room's provider reports, and the status the
-- teacher set over the one Maple works out, with every change kept. lessons_lessonattendance stays the
-- record the rest of Maple reads; saving the register writes it too.
CREATE TABLE live_class_register (
    session_id     bigint      NOT NULL REFERENCES live_sessions_livesession(id) ON DELETE CASCADE,
    student_id     bigint      NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    joined_at      timestamptz,
    left_at        timestamptz,
    engagement_pct smallint CHECK (engagement_pct BETWEEN 0 AND 100),
    status         text CHECK (status IN ('present_engaged', 'present_passive', 'partial', 'late', 'absent', 'excused')),
    reason_code    text        NOT NULL DEFAULT '',
    notes          text        NOT NULL DEFAULT '' CHECK (length(notes) <= 1000),
    set_by         bigint REFERENCES accounts_user(id) ON DELETE SET NULL,
    set_at         timestamptz,
    PRIMARY KEY (session_id, student_id),
    CHECK (left_at IS NULL OR joined_at IS NULL OR left_at >= joined_at),
    CHECK ((status IS NULL) = (set_at IS NULL))
);

-- Every status a teacher set on the register, by whom and why.
CREATE TABLE live_class_register_changes (
    id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    session_id  bigint      NOT NULL REFERENCES live_sessions_livesession(id) ON DELETE CASCADE,
    student_id  bigint      NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    from_status text        NOT NULL,
    to_status   text        NOT NULL,
    reason_code text        NOT NULL DEFAULT '',
    notes       text        NOT NULL DEFAULT '',
    changed_by  bigint      NOT NULL REFERENCES accounts_user(id),
    changed_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX live_class_register_changes_session ON live_class_register_changes (session_id, changed_at);

-- A class recording's chapters, and the picture its player shows before it plays.
CREATE TABLE lessons_recording_chapters (
    id                bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    recording_id      bigint NOT NULL REFERENCES lessons_lessonrecording(id) ON DELETE CASCADE,
    starts_at_seconds integer NOT NULL CHECK (starts_at_seconds >= 0),
    title             text    NOT NULL CHECK (length(title) BETWEEN 1 AND 200),
    UNIQUE (recording_id, starts_at_seconds)
);
ALTER TABLE lessons_lessonrecording ADD COLUMN poster_key text NOT NULL DEFAULT '';

-- A class's cover picture (a site image key), shown beside the class's name.
CREATE TABLE class_covers (
    class_id  bigint PRIMARY KEY REFERENCES classes_class(id) ON DELETE CASCADE,
    image_key text   NOT NULL CHECK (image_key <> '')
);

-- +goose Down
DROP TABLE class_covers;
ALTER TABLE lessons_lessonrecording DROP COLUMN poster_key;
DROP TABLE lessons_recording_chapters;
DROP TABLE live_class_register_changes;
DROP TABLE live_class_register;
