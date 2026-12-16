-- +goose Up
-- Video Lessons (/learn/lessons) as its design draws it: where each learner is in a recorded lesson and whether
-- they watched it to the end, the lessons they saved to watch later or downloaded, who uploaded each recording,
-- and a lesson's views, likes, comments and rating from before Maple kept them (brought forward; views since are
-- counted from the learners who watched).
CREATE TABLE lesson_watch_progress (
    user_id    bigint      NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    lesson_id  bigint      NOT NULL REFERENCES lessons_lesson(id) ON DELETE CASCADE,
    -- Where they are, in seconds from the start.
    seconds    integer     NOT NULL CHECK (seconds >= 0),
    -- Once watched to the end it stays finished, even when started again.
    completed  boolean     NOT NULL DEFAULT false,
    watched_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, lesson_id)
);
CREATE INDEX lesson_watch_progress_lesson ON lesson_watch_progress (lesson_id);

CREATE TABLE lesson_saves (
    user_id   bigint      NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    lesson_id bigint      NOT NULL REFERENCES lessons_lesson(id) ON DELETE CASCADE,
    list      text        NOT NULL CHECK (list IN ('later', 'downloaded')),
    saved_at  timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, lesson_id, list)
);

CREATE TABLE lesson_video_brought_forward (
    lesson_id bigint       PRIMARY KEY REFERENCES lessons_lesson(id) ON DELETE CASCADE,
    views     integer      NOT NULL DEFAULT 0 CHECK (views >= 0),
    likes     integer      NOT NULL DEFAULT 0 CHECK (likes >= 0),
    comments  integer      NOT NULL DEFAULT 0 CHECK (comments >= 0),
    -- Out of 5; none where it was never rated.
    rating    numeric(2,1) CHECK (rating BETWEEN 0 AND 5)
);

ALTER TABLE lessons_lessonrecording
    ADD COLUMN uploaded_by_id bigint REFERENCES accounts_user(id) ON DELETE SET NULL,
    -- What its chalkboard thumbnail writes, such as "y = x²"; empty draws the lesson's topic.
    ADD COLUMN board text NOT NULL DEFAULT '' CHECK (length(board) <= 40);

-- +goose Down
ALTER TABLE lessons_lessonrecording DROP COLUMN board, DROP COLUMN uploaded_by_id;
DROP TABLE lesson_video_brought_forward;
DROP TABLE lesson_saves;
DROP TABLE lesson_watch_progress;
