-- +goose Up
-- Maple Command's AI-assisted Trust, Safety & Teacher Verification Queue (Dec 2026): the teacher applications Maple
-- screened before applications were made on Maple itself, each with the AI pre-screen's checks, quality score and
-- safeguarding screening, the documents the applicant submitted and every decision a Maple admin took on it.
-- Applications made on Maple (teacher_applications) are listed after them and decided through their own service.
CREATE TABLE command_teacher_screenings (
    id            bigserial   PRIMARY KEY,
    ref           text        NOT NULL UNIQUE CHECK (ref ~ '^APP-[0-9]{4}-[0-9]{5}$'),
    name          text        NOT NULL CHECK (char_length(name) BETWEEN 1 AND 120),
    country       text        NOT NULL CHECK (char_length(country) BETWEEN 1 AND 60),
    flag          text        NOT NULL CHECK (flag ~ '^[A-Z]{2}$'),
    subjects      text        NOT NULL CHECK (char_length(subjects) BETWEEN 1 AND 120),
    level         text        NOT NULL CHECK (char_length(level) BETWEEN 1 AND 60),
    photo_key     text        NOT NULL DEFAULT '',
    -- The AI pre-screen's checks, in order: [{"label": "Identity Verified", "state": "ok" | "warn" | "fail"}].
    checks        jsonb       NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(checks) = 'array'),
    score         int         NOT NULL CHECK (score BETWEEN 0 AND 100),
    safeguarding  text        NOT NULL CHECK (safeguarding IN ('clear', 'alert')),
    status        text        NOT NULL CHECK (status IN ('ready', 'review', 'flagged', 'info', 'escalated', 'approved', 'rejected', 'blocked')),
    submitted_at  timestamptz NOT NULL,
    -- The AI's full read where Maple kept it: {"confidence": ..., "rows": [{label, result, pct}], "fit": [{label, value}]}.
    ai_read       jsonb       CHECK (ai_read IS NULL OR jsonb_typeof(ai_read) = 'object'),
    assigned_to   bigint      REFERENCES accounts_user(id) ON DELETE SET NULL,
    position      int         NOT NULL,
    created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX command_teacher_screenings_queue ON command_teacher_screenings (status, position);

-- The documents an applicant submitted, as the screening recorded them; Maple kept no copy of the files.
CREATE TABLE command_screening_documents (
    screening_id  bigint      NOT NULL REFERENCES command_teacher_screenings(id) ON DELETE CASCADE,
    position      int         NOT NULL,
    title         text        NOT NULL CHECK (char_length(title) BETWEEN 1 AND 120),
    file_name     text        NOT NULL CHECK (char_length(file_name) BETWEEN 1 AND 200),
    PRIMARY KEY (screening_id, position)
);

-- Every decision, note and assignment on a screened application, newest last; the queue's audit trail.
CREATE TABLE command_screening_decisions (
    id            bigserial   PRIMARY KEY,
    screening_id  bigint      NOT NULL REFERENCES command_teacher_screenings(id) ON DELETE CASCADE,
    action        text        NOT NULL CHECK (action IN ('approve', 'reject', 'block', 'requestInfo', 'escalate', 'note', 'assign')),
    note          text        NOT NULL DEFAULT '' CHECK (char_length(note) <= 500),
    -- An approval despite failed checks or a safeguarding alert.
    override      boolean     NOT NULL DEFAULT false,
    decided_by    bigint      REFERENCES accounts_user(id) ON DELETE SET NULL,
    by_name       text        NOT NULL CHECK (char_length(by_name) BETWEEN 1 AND 120),
    decided_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX command_screening_decisions_trail ON command_screening_decisions (screening_id, id);

-- +goose Down
DROP TABLE command_screening_decisions;
DROP TABLE command_screening_documents;
DROP TABLE command_teacher_screenings;
