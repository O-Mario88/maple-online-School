-- +goose Up
-- Maple Shorts keep their own views, ratings and comments (Edwin, 18 Dec 2026: "Add the view counts, ratings and
-- comments"). A short is the clip id in site_content 'shorts'; what a clip gathered before these records is
-- brought forward in maple_brought_forward (page 'shorts', measure 'views:<id>', 'likes:<id>', 'comments:<id>').
CREATE TABLE short_views (
    short_id text PRIMARY KEY CHECK (short_id ~ '^[a-z0-9-]{1,60}$'),
    views bigint NOT NULL DEFAULT 0 CHECK (views >= 0)
);

-- The design's rail rates a short with like (1) or dislike (-1); one rating for each person.
CREATE TABLE short_reactions (
    short_id text NOT NULL CHECK (short_id ~ '^[a-z0-9-]{1,60}$'),
    user_id bigint NOT NULL REFERENCES accounts_user (id) ON DELETE CASCADE,
    value smallint NOT NULL CHECK (value IN (1, -1)),
    updated_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (short_id, user_id)
);
CREATE INDEX idx_short_reactions_user ON short_reactions (user_id);

-- Public comments, held to the same safety check as messages between learners and teachers.
CREATE TABLE short_comments (
    id bigserial PRIMARY KEY,
    short_id text NOT NULL CHECK (short_id ~ '^[a-z0-9-]{1,60}$'),
    user_id bigint NOT NULL REFERENCES accounts_user (id) ON DELETE CASCADE,
    body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 500),
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_short_comments_short ON short_comments (short_id, created_at DESC);

-- +goose Down
DROP TABLE short_comments;
DROP TABLE short_reactions;
DROP TABLE short_views;
