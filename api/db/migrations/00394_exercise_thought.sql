-- +goose Up
-- After a try at an exercise the learner is now and then asked about one question: to correct a wrong answer, or to
-- explain a right one (docs/learning-framework.md). It is theirs to answer or leave, and never changes the score.
-- The question asked is decided when the try is marked; thought is what they wrote.
ALTER TABLE exercise_attempts
    ADD COLUMN ask_question bigint,
    ADD COLUMN ask_kind     text NOT NULL DEFAULT '' CHECK (ask_kind IN ('', 'correct', 'explain')),
    ADD COLUMN thought      text NOT NULL DEFAULT '' CHECK (length(thought) <= 1000),
    ADD CONSTRAINT exercise_attempts_ask CHECK ((ask_question IS NULL) = (ask_kind = ''));

-- +goose Down
ALTER TABLE exercise_attempts DROP CONSTRAINT exercise_attempts_ask, DROP COLUMN thought, DROP COLUMN ask_kind, DROP COLUMN ask_question;
