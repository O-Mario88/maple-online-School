-- +goose Up
-- When the exam centre first opens each of a candidate's documents, and who opened it (audit D-33, Edwin
-- 22 Dec 2026): the centre must open at least one before it accepts the candidate.
ALTER TABLE exam_application_documents
    ADD COLUMN opened_at timestamptz,
    ADD COLUMN opened_by bigint REFERENCES accounts_user (id);

-- +goose Down
ALTER TABLE exam_application_documents
    DROP COLUMN opened_by,
    DROP COLUMN opened_at;
