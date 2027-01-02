-- +goose Up
-- A picture of a teacher's file for its card: a PDF's first page, a still of a video, or a large picture made small. The
-- teacher's own device draws it, and it opens only by a signed link, as the file does. It stands for one version of the
-- file; once that is corrected, a new one is drawn.
CREATE TABLE library_file_fronts (
    item_id      uuid        PRIMARY KEY REFERENCES resources_contentitem (id) ON DELETE CASCADE,
    version      int         NOT NULL CHECK (version >= 1),
    storage_key  text        NOT NULL,
    content_type text        NOT NULL CHECK (content_type IN ('image/jpeg', 'image/png')),
    made_at      timestamptz NOT NULL DEFAULT now()
);

-- +goose Down
DROP TABLE library_file_fronts;
