-- +goose Up
-- The files a school keeps with a journal entry: the receipt, invoice or bank slip behind it. The file itself is in
-- the media store under blob_key; the row says whose it is and what it is called.
CREATE TABLE fin_entry_files (
    id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    school_id    bigint      NOT NULL REFERENCES institutions_institution(id),
    entry_id     bigint      NOT NULL REFERENCES fin_manual_entries(id),
    name         text        NOT NULL CHECK (length(name) BETWEEN 1 AND 200),
    content_type text        NOT NULL CHECK (content_type IN ('application/pdf', 'image/jpeg', 'image/png')),
    size_bytes   integer     NOT NULL CHECK (size_bytes BETWEEN 1 AND 10485760),
    blob_key     text        NOT NULL UNIQUE,
    created_by   bigint      REFERENCES accounts_user(id),
    created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX fin_entry_files_entry ON fin_entry_files (entry_id);

-- +goose Down
DROP TABLE fin_entry_files;
