-- +goose Up
-- A reader's own highlights in a library book: the words they marked on a page, the colour, and where those
-- words sit on the page as boxes measured from its top left corner in fractions of its width and height
-- ([x, y, width, height]), so the reader can draw them at any zoom. Private to the person who made them; they
-- go with the book or the person when either is removed.
CREATE TABLE library_highlights (
    id         uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
    item_id    uuid        NOT NULL REFERENCES resources_contentitem(id) ON DELETE CASCADE,
    user_id    bigint      NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    page       int         NOT NULL CHECK (page BETWEEN 1 AND 100000),
    quote      text        NOT NULL CHECK (char_length(quote) BETWEEN 1 AND 1000 AND quote = btrim(quote)),
    color      text        NOT NULL CHECK (color IN ('yellow', 'green', 'blue')),
    rects      jsonb       NOT NULL CHECK (jsonb_typeof(rects) = 'array' AND jsonb_array_length(rects) BETWEEN 1 AND 50),
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX library_highlights_reader ON library_highlights (user_id, item_id, page, created_at);

-- +goose Down
DROP TABLE library_highlights;
