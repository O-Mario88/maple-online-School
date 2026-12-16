-- +goose Up
-- A teacher's application to teach on Maple (Dec 2026), one per account. It stays a draft while they fill it
-- in; they submit it, and a Maple administrator approves it (the account becomes a verified teacher) or
-- declines it with a reason. Editing a declined application makes it a draft again. The answers are the
-- form's (internal/teachapply.Answers); the account keeps the name and email.
CREATE TABLE teacher_applications (
    user_id        bigint      PRIMARY KEY REFERENCES accounts_user(id) ON DELETE CASCADE,
    status         text        NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'submitted', 'approved', 'declined')),
    answers        jsonb       NOT NULL DEFAULT '{}'::jsonb,
    submitted_at   timestamptz,
    decided_at     timestamptz,
    decided_by     bigint      REFERENCES accounts_user(id) ON DELETE SET NULL,
    decline_reason text        NOT NULL DEFAULT '' CHECK (char_length(decline_reason) <= 500),
    created_at     timestamptz NOT NULL DEFAULT now(),
    updated_at     timestamptz NOT NULL DEFAULT now(),
    CHECK (status = 'draft' OR submitted_at IS NOT NULL),
    CHECK ((status IN ('approved', 'declined')) = (decided_at IS NOT NULL))
);
CREATE INDEX teacher_applications_queue ON teacher_applications (status, submitted_at);

-- The documents an application carries: a government ID, academic certificates, a teaching licence and any
-- others. The bytes live in media.Blobs under storage_key and open only by a signed link that expires, for
-- the applicant and Maple administrators.
CREATE TABLE teacher_application_documents (
    id           uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id      bigint      NOT NULL REFERENCES teacher_applications(user_id) ON DELETE CASCADE,
    kind         text        NOT NULL CHECK (kind IN ('government_id', 'academic', 'teaching_license', 'other')),
    file_name    text        NOT NULL CHECK (char_length(file_name) BETWEEN 1 AND 200),
    content_type text        NOT NULL CHECK (content_type IN ('application/pdf', 'image/jpeg', 'image/png')),
    size_bytes   int         NOT NULL CHECK (size_bytes BETWEEN 1 AND 10485760),
    sha256       text        NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
    storage_key  text        NOT NULL UNIQUE,
    created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX teacher_application_documents_owner ON teacher_application_documents (user_id, kind);

-- +goose Down
DROP TABLE teacher_application_documents;
DROP TABLE teacher_applications;
