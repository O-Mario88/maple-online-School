-- +goose Up
-- The files a learner attaches to a School Network application (audit D-22): until now only their names went with
-- it. One file per document the school asks for; a new one replaces it while the application is still a draft.
-- The bytes live in blob storage under blob_key.
CREATE TABLE network_application_files (
    id             bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    application_id bigint      NOT NULL REFERENCES network_applications(id) ON DELETE CASCADE,
    doc_key        text        NOT NULL CHECK (doc_key <> ''),
    file_name      text        NOT NULL CHECK (file_name <> '' AND length(file_name) <= 200),
    mime_type      text        NOT NULL,
    size_bytes     integer     NOT NULL CHECK (size_bytes > 0),
    blob_key       text        NOT NULL,
    uploaded_at    timestamptz NOT NULL DEFAULT now(),
    UNIQUE (application_id, doc_key)
);

-- +goose Down
DROP TABLE network_application_files;
