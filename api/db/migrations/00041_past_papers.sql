-- +goose Up
-- Past exam papers for the public past paper page (internal/pastpapers): /past-papers/{board}/{subject}/{year}.
-- Question 1 is free to answer and mark on the page; the rest of the paper needs an account.
CREATE TABLE past_papers (
    id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    -- The address segments, lower case ("uneb-uce", "mathematics").
    board         text    NOT NULL CHECK (board ~ '^[a-z0-9][a-z0-9-]{0,39}$'),
    subject       text    NOT NULL CHECK (subject ~ '^[a-z0-9][a-z0-9-]{0,59}$'),
    year          integer NOT NULL CHECK (year BETWEEN 1950 AND 2100),
    title         text    NOT NULL CHECK (length(title) BETWEEN 3 AND 160),
    -- The board as the sidebar names it ("UNEB (Uganda)") and in full.
    board_label   text    NOT NULL CHECK (board_label <> ''),
    board_name    text    NOT NULL CHECK (board_name <> ''),
    exam          text    NOT NULL DEFAULT '',
    subject_name  text    NOT NULL CHECK (subject_name <> ''),
    level         text    NOT NULL DEFAULT '',
    crest_asset   text    REFERENCES site_assets(key),
    -- Shown instead of a crest ("🇰🇪").
    flag          text    NOT NULL DEFAULT '',
    total_marks   integer NOT NULL CHECK (total_marks > 0),
    duration      text    NOT NULL DEFAULT '',
    questions     integer NOT NULL CHECK (questions > 0),
    files         text    NOT NULL DEFAULT '',
    formulae      text[]  NOT NULL DEFAULT '{}',
    -- Question 1: {marks, parts: [{label, text}], figure (a site_assets key), figure_label,
    -- expected: [{part, value, marks}] (the numbers that earn marks), solution: [...], hint}.
    free_question jsonb   NOT NULL CHECK (jsonb_typeof(free_question) = 'object'),
    published     boolean NOT NULL DEFAULT true,
    updated_at    timestamptz NOT NULL DEFAULT now(),
    UNIQUE (board, subject, year)
);

-- +goose Down
DROP TABLE past_papers;
