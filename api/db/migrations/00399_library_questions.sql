-- +goose Up
-- Questions a class's teacher asks about pages of a library book, met by the learner when they reach the last of those
-- pages. They belong to one edition of the book (its file's fingerprint): when the file is replaced its pages may have
-- moved, so learners aren't asked again until the teacher has checked each question against the new file. The quote is
-- words on the page, to find the place again.
CREATE TABLE library_questions (
    id         bigint      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    item_id    uuid        NOT NULL REFERENCES resources_contentitem(id) ON DELETE CASCADE,
    class_id   bigint      NOT NULL REFERENCES classes_class(id) ON DELETE CASCADE,
    edition    text        NOT NULL CHECK (edition ~ '^[0-9a-f]{64}$'),
    from_page  integer     NOT NULL CHECK (from_page BETWEEN 1 AND 100000),
    to_page    integer     NOT NULL CHECK (to_page BETWEEN from_page AND 100000),
    quote      text        NOT NULL DEFAULT '' CHECK (length(quote) <= 300),
    question   text        NOT NULL CHECK (length(question) BETWEEN 1 AND 300),
    -- What the learner reads once they have answered.
    note       text        NOT NULL DEFAULT '' CHECK (length(note) <= 1000),
    written_by bigint      REFERENCES accounts_user(id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    -- Taken off after learners had met it, so what they wrote is kept.
    retired_at timestamptz
);
CREATE INDEX library_questions_item ON library_questions (item_id, class_id, to_page);
CREATE INDEX library_questions_class ON library_questions (class_id);
CREATE INDEX library_questions_written_by ON library_questions (written_by) WHERE written_by IS NOT NULL;

-- What a learner wrote, or that they left the question. An answer stands; one they left may still be answered.
CREATE TABLE library_question_answers (
    question_id bigint      NOT NULL REFERENCES library_questions(id) ON DELETE CASCADE,
    user_id     bigint      NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    answer      text        NOT NULL DEFAULT '' CHECK (length(answer) <= 1000),
    skipped     boolean     NOT NULL DEFAULT false,
    answered_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (question_id, user_id),
    CHECK (skipped = (answer = ''))
);
CREATE INDEX library_question_answers_user ON library_question_answers (user_id);

-- +goose Down
DROP TABLE library_question_answers;
DROP TABLE library_questions;
