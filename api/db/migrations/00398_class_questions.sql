-- +goose Up
-- Questions a teacher puts to a live class through Maple, whatever room the class meets in: a vote, a problem whose
-- solutions the class compares without names, and a short task at the end. Each learner answers for themselves, and
-- nothing the class answered is shown to a learner before the question closes. None of it is marked.
CREATE TABLE live_class_questions (
    id         bigint      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    session_id bigint      NOT NULL REFERENCES live_sessions_livesession(id) ON DELETE CASCADE,
    kind       text        NOT NULL CHECK (kind IN ('vote', 'compare', 'exit')),
    question   text        NOT NULL CHECK (length(question) BETWEEN 1 AND 300),
    options    text[]      NOT NULL DEFAULT '{}',
    -- The right option of a vote, from 0; none for one that asks an opinion.
    correct    smallint,
    -- Not opened yet: only the teacher sees it.
    opened_at  timestamptz,
    -- When it closes by itself; none waits for the teacher.
    closes_at  timestamptz,
    closed_at  timestamptz,
    written_by bigint      REFERENCES accounts_user(id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    CHECK (CASE WHEN kind = 'vote' THEN cardinality(options) BETWEEN 2 AND 4 ELSE cardinality(options) = 0 END),
    CHECK (correct IS NULL OR (correct >= 0 AND correct < cardinality(options))),
    CHECK (opened_at IS NOT NULL OR (closes_at IS NULL AND closed_at IS NULL))
);
CREATE INDEX live_class_questions_session ON live_class_questions (session_id, id);
CREATE INDEX live_class_questions_written_by ON live_class_questions (written_by) WHERE written_by IS NOT NULL;

-- One learner's answer: the option they chose, or what they wrote. Shared is the teacher's choice to show a written
-- solution to the class, without the learner's name.
CREATE TABLE live_class_answers (
    question_id bigint      NOT NULL REFERENCES live_class_questions(id) ON DELETE CASCADE,
    user_id     bigint      NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    choice      smallint    CHECK (choice >= 0),
    answer      text        NOT NULL DEFAULT '' CHECK (length(answer) <= 1000),
    shared      boolean     NOT NULL DEFAULT false,
    answered_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (question_id, user_id),
    CHECK ((choice IS NULL) = (answer <> '')),
    CHECK (NOT shared OR choice IS NULL)
);
CREATE INDEX live_class_answers_user ON live_class_answers (user_id);

-- Whether a question has stopped taking answers. A timed one waits ten seconds more, so an answer sent in time over
-- a slow connection still counts.
-- +goose StatementBegin
CREATE FUNCTION live_class_question_closed(closes_at timestamptz, closed_at timestamptz) RETURNS boolean
    LANGUAGE sql STABLE AS $$ SELECT closed_at IS NOT NULL OR COALESCE(closes_at + interval '10 seconds' <= now(), false) $$;
-- +goose StatementEnd

-- How many seconds an open question has left before it closes by itself; null once closed, or when its teacher closes it.
-- +goose StatementBegin
CREATE FUNCTION live_class_question_seconds(closes_at timestamptz, closed_at timestamptz) RETURNS integer
    LANGUAGE sql STABLE AS $$ SELECT CASE WHEN closes_at IS NOT NULL AND NOT live_class_question_closed(closes_at, closed_at)
        THEN GREATEST(0, ceil(extract(epoch FROM closes_at - now())))::integer END $$;
-- +goose StatementEnd

-- +goose Down
DROP FUNCTION live_class_question_seconds(timestamptz, timestamptz);
DROP FUNCTION live_class_question_closed(timestamptz, timestamptz);
DROP TABLE live_class_answers;
DROP TABLE live_class_questions;
