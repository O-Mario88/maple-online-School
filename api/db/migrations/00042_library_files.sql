-- +goose Up
-- The file a library item opens, held by Maple (a PDF a teacher uploaded), one per item. The bytes live in
-- media.Blobs under storage_key; sha256 names the version, so a saved copy can tell when it has changed.
-- Files the retired Django server held (resources_contentitem.file) are not carried over: nothing serves them.
CREATE TABLE library_files (
    item_id      uuid        PRIMARY KEY REFERENCES resources_contentitem(id) ON DELETE CASCADE,
    content_type text        NOT NULL CHECK (content_type = 'application/pdf'),
    size_bytes   int         NOT NULL CHECK (size_bytes BETWEEN 1 AND 52428800),
    sha256       text        NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
    storage_key  text        NOT NULL UNIQUE,
    uploaded_by  bigint      NOT NULL REFERENCES accounts_user(id),
    created_at   timestamptz NOT NULL DEFAULT now()
);

-- +goose Down
DROP TABLE library_files;
