-- +goose Up
-- A reader's own notes and bookmarks in a library book, by page. They are private to the person who made
-- them and go with the book or the person when either is removed.
CREATE TABLE library_notes (
    id         uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
    item_id    uuid        NOT NULL REFERENCES resources_contentitem(id) ON DELETE CASCADE,
    user_id    bigint      NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    page       int         NOT NULL CHECK (page BETWEEN 1 AND 100000),
    body       text        NOT NULL CHECK (char_length(body) BETWEEN 1 AND 2000 AND body = btrim(body)),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX library_notes_reader ON library_notes (user_id, item_id, page, created_at);

CREATE TABLE library_bookmarks (
    item_id    uuid        NOT NULL REFERENCES resources_contentitem(id) ON DELETE CASCADE,
    user_id    bigint      NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    page       int         NOT NULL CHECK (page BETWEEN 1 AND 100000),
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, item_id, page)
);

-- +goose Down
DROP TABLE library_bookmarks;
DROP TABLE library_notes;
