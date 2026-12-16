-- +goose Up
-- Practice papers for the learner's exam simulator (internal/practice, /learn/paper): the objective section of
-- a past paper, answered against the clock and marked as the learner answers. Each question keeps its
-- options, the right one, the worked steps, the marking scheme and the topic it tests. Maple keeps no
-- teacher walkthrough videos and no attempts yet, so neither is stored.
CREATE TABLE practice_papers (
    id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    -- The same address segments as past_papers ("uneb-uce", "mathematics").
    board         text    NOT NULL CHECK (board ~ '^[a-z0-9][a-z0-9-]{0,39}$'),
    subject       text    NOT NULL CHECK (subject ~ '^[a-z0-9][a-z0-9-]{0,59}$'),
    year          integer NOT NULL CHECK (year BETWEEN 1950 AND 2100),
    -- Which paper of that sitting ("Paper 1").
    paper         text    NOT NULL CHECK (paper <> '' AND length(paper) <= 40),
    -- The exam's short name ("UCE") and the subject in full and short ("Mathematics", "Math").
    exam          text    NOT NULL CHECK (exam <> '' AND length(exam) <= 40),
    subject_name  text    NOT NULL CHECK (subject_name <> '' AND length(subject_name) <= 60),
    subject_short text    NOT NULL CHECK (subject_short <> '' AND length(subject_short) <= 30),
    -- The section that is practised ("Section A") and the line under the title.
    section       text    NOT NULL CHECK (section <> '' AND length(section) <= 40),
    sub           text    NOT NULL DEFAULT '' CHECK (length(sub) <= 240),
    minutes       integer NOT NULL CHECK (minutes BETWEEN 1 AND 600),
    published     boolean NOT NULL DEFAULT true,
    updated_at    timestamptz NOT NULL DEFAULT now(),
    UNIQUE (board, subject, year, paper)
);

CREATE TABLE practice_questions (
    paper_id     bigint  NOT NULL REFERENCES practice_papers(id) ON DELETE CASCADE,
    n            integer NOT NULL CHECK (n BETWEEN 1 AND 200),
    text         text    NOT NULL CHECK (text <> ''),
    figure_asset text    REFERENCES site_assets(key),
    -- What the figure shows, for screen readers.
    figure_label text    NOT NULL DEFAULT '',
    options      text[]  NOT NULL CHECK (cardinality(options) BETWEEN 2 AND 6),
    -- The right option, counted from 0.
    answer       integer NOT NULL CHECK (answer >= 0 AND answer < cardinality(options)),
    domain       text    NOT NULL CHECK (domain IN ('knowledge', 'skills')),
    -- The answer in one line ("The length of AC is 10 cm.").
    summary      text    NOT NULL DEFAULT '',
    -- [{"label", "math"}]
    steps        jsonb   NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(steps) = 'array'),
    -- {"award", "answer", "notes": []}
    scheme       jsonb   NOT NULL CHECK (jsonb_typeof(scheme) = 'object'),
    -- {"title", "meta"}
    topic        jsonb   NOT NULL CHECK (jsonb_typeof(topic) = 'object'),
    PRIMARY KEY (paper_id, n)
);

-- +goose Down
DROP TABLE practice_questions;
DROP TABLE practice_papers;
