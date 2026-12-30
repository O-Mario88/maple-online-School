-- +goose Up
-- When a Maple administrator first opened a paper an applicant to teach sent, and who (acceptance audit, A92). The queue
-- called every paper "Verified" as soon as it arrived; now an application is approved only once somebody has looked at
-- its ID and its certificates.
ALTER TABLE teacher_application_documents
    ADD COLUMN opened_at timestamptz,
    ADD COLUMN opened_by bigint REFERENCES accounts_user(id) ON DELETE SET NULL;

-- +goose Down
ALTER TABLE teacher_application_documents DROP COLUMN opened_by, DROP COLUMN opened_at;
