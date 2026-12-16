-- +goose Up
-- A learner's own record on Past Papers (/learn/past-papers) and the exam simulator (/learn/paper): the
-- practice papers they saved and the attempts they made. Both are private to the learner and go with the
-- learner or the paper. The server marks every attempt from its own answers; a paper keeps at most one
-- unfinished attempt per learner, replaced as they go on and by the attempt they submit.
CREATE TABLE practice_paper_saves (
    user_id    bigint      NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    paper_id   bigint      NOT NULL REFERENCES practice_papers(id) ON DELETE CASCADE,
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, paper_id)
);

CREATE TABLE practice_attempts (
    id         bigint      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id    bigint      NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    paper_id   bigint      NOT NULL REFERENCES practice_papers(id) ON DELETE CASCADE,
    -- {"<question number>": <option, from 0>}, as the learner checked them.
    answers    jsonb       NOT NULL CHECK (jsonb_typeof(answers) = 'object'),
    answered   integer     NOT NULL CHECK (answered >= 0),
    correct    integer     NOT NULL CHECK (correct >= 0 AND correct <= answered),
    total      integer     NOT NULL CHECK (total >= 1 AND answered <= total),
    -- Submitted (true) or left part-way (false).
    completed  boolean     NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX practice_attempts_learner ON practice_attempts (user_id, created_at DESC, id DESC);
CREATE UNIQUE INDEX practice_attempts_one_unfinished ON practice_attempts (user_id, paper_id) WHERE NOT completed;

-- +goose Down
DROP TABLE practice_attempts;
DROP TABLE practice_paper_saves;
