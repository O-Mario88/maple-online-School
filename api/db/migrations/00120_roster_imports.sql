-- +goose Up
-- The Roster Manager (school admin › Rosters): a school's imports of students, teachers or parents from a CSV or Excel
-- file. An import keeps the file's headings, the field each column fills (as Maple first matched it and as the school
-- set it) and every row as the file had it, with the fixes the school made on Maple; a row's status (ready, missing an
-- email, already at the school) is worked out each time it is read. A school has one open import at a time.
--
-- Rows of a file Maple holds no copy of (the design's sample, from before these records) are counted on the import
-- by their status, brought forward (bf_ready, bf_review, bf_duplicates), so the import's summary still adds up.
--
-- Parent claim codes sent by text are kept in sms_outbox. Maple has no SMS provider yet, so each message is recorded
-- there (provider 'sandbox') and not sent.

CREATE TABLE roster_imports (
    id             bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    school_id      bigint      NOT NULL REFERENCES institutions_institution(id) ON DELETE CASCADE,
    audience       text        NOT NULL CHECK (audience IN ('students', 'teachers', 'parents')),
    file_name      text        NOT NULL CHECK (length(file_name) BETWEEN 1 AND 200),
    file_bytes     bigint      NOT NULL DEFAULT 0 CHECK (file_bytes >= 0),
    columns        jsonb       NOT NULL CHECK (jsonb_typeof(columns) = 'array'),
    detected       jsonb       NOT NULL CHECK (jsonb_typeof(detected) = 'array'),
    mapping        jsonb       NOT NULL CHECK (jsonb_typeof(mapping) = 'array'),
    total_rows     integer     NOT NULL CHECK (total_rows >= 0),
    status         text        NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'completed', 'cancelled')),
    imported_count integer     NOT NULL DEFAULT 0 CHECK (imported_count >= 0),
    error_count    integer     NOT NULL DEFAULT 0 CHECK (error_count >= 0),
    bf_ready       integer     NOT NULL DEFAULT 0 CHECK (bf_ready >= 0),
    bf_review      integer     NOT NULL DEFAULT 0 CHECK (bf_review >= 0),
    bf_duplicates  integer     NOT NULL DEFAULT 0 CHECK (bf_duplicates >= 0),
    created_by     bigint      REFERENCES accounts_user(id) ON DELETE SET NULL,
    created_at     timestamptz NOT NULL DEFAULT now(),
    completed_at   timestamptz
);
CREATE INDEX roster_imports_school ON roster_imports (school_id, status, created_at DESC);
CREATE UNIQUE INDEX roster_imports_one_open ON roster_imports (school_id) WHERE status = 'open';

CREATE TABLE roster_import_rows (
    id        bigint  GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    import_id bigint  NOT NULL REFERENCES roster_imports(id) ON DELETE CASCADE,
    n         integer NOT NULL CHECK (n >= 1),
    raw       jsonb   NOT NULL CHECK (jsonb_typeof(raw) = 'array'),
    fixes     jsonb   NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(fixes) = 'object'),
    state     text    NOT NULL DEFAULT 'pending' CHECK (state IN ('pending', 'imported', 'removed')),
    -- The account the row became: the new learner, or the person invited.
    person_id bigint  REFERENCES accounts_user(id) ON DELETE SET NULL,
    UNIQUE (import_id, n)
);
CREATE INDEX roster_import_rows_person ON roster_import_rows (person_id) WHERE person_id IS NOT NULL;

CREATE TABLE sms_outbox (
    id         bigint      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    school_id  bigint      REFERENCES institutions_institution(id) ON DELETE SET NULL,
    to_phone   text        NOT NULL CHECK (length(to_phone) BETWEEN 3 AND 40),
    body       text        NOT NULL CHECK (length(body) BETWEEN 1 AND 480),
    purpose    text        NOT NULL CHECK (purpose IN ('claim_code')),
    provider   text        NOT NULL DEFAULT 'sandbox' CHECK (provider IN ('sandbox')),
    sent_by    bigint      REFERENCES accounts_user(id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX sms_outbox_school ON sms_outbox (school_id, created_at DESC);

-- +goose Down
DROP TABLE sms_outbox;
DROP TABLE roster_import_rows;
DROP TABLE roster_imports;
