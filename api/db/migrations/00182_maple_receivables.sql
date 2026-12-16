-- +goose Up
-- Maple Command › Finance › Enterprise Accounts Receivable (/command/finance/receivables):
-- institutional contract receivables, payment commitments (promises to pay), and collection activity
-- log. Platform totals and monthly trend from before these records live in maple_brought_forward
-- under page = 'receivables'.

CREATE TABLE maple_receivables (
    id                 bigserial PRIMARY KEY,
    contract_number    text   NOT NULL UNIQUE CHECK (contract_number ~ '^[A-Z]{2,6}-[0-9]{4}-[0-9]{4}$'),
    institution        text   NOT NULL CHECK (char_length(institution) BETWEEN 1 AND 120),
    plan               text   NOT NULL CHECK (plan IN ('Enterprise Plus', 'School Standard', 'School Premium')),
    contract_value_ugx bigint NOT NULL CHECK (contract_value_ugx > 0),
    invoiced_ugx       bigint NOT NULL CHECK (invoiced_ugx >= 0),
    paid_ugx           bigint NOT NULL DEFAULT 0 CHECK (paid_ugx >= 0 AND paid_ugx <= invoiced_ugx),
    oldest_due         date   NOT NULL,
    contact_email      text   NOT NULL DEFAULT ''
        CHECK (contact_email = '' OR contact_email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'),
    position           int    NOT NULL DEFAULT 0,
    updated_at         timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX maple_receivables_order ON maple_receivables (position ASC, id ASC);

CREATE TABLE maple_ar_commitments (
    id             bigserial PRIMARY KEY,
    code           text    NOT NULL UNIQUE CHECK (char_length(code) BETWEEN 1 AND 64),
    receivable_id  bigint  NOT NULL REFERENCES maple_receivables(id) ON DELETE CASCADE,
    amount_ugx     bigint  NOT NULL CHECK (amount_ugx > 0),
    due_on         date    NOT NULL,
    kept           boolean NOT NULL DEFAULT false,
    broken_before  boolean NOT NULL DEFAULT false,
    created_by     bigint  REFERENCES accounts_user(id) ON DELETE SET NULL,
    created_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX maple_ar_commitments_receivable ON maple_ar_commitments (receivable_id, kept, due_on);

CREATE TABLE maple_ar_activity (
    id             bigserial PRIMARY KEY,
    receivable_id  bigint REFERENCES maple_receivables(id) ON DELETE SET NULL,
    kind           text   NOT NULL CHECK (kind IN ('payment', 'promise', 'reminder', 'followup')),
    text           text   NOT NULL CHECK (char_length(text) BETWEEN 1 AND 300),
    when_label     text   NOT NULL DEFAULT '' CHECK (char_length(when_label) <= 40),
    by_user_id     bigint REFERENCES accounts_user(id) ON DELETE SET NULL,
    at             timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX maple_ar_activity_at ON maple_ar_activity (at DESC, id DESC);

-- +goose Down
DROP TABLE IF EXISTS maple_ar_activity;
DROP TABLE IF EXISTS maple_ar_commitments;
DROP TABLE IF EXISTS maple_receivables;
