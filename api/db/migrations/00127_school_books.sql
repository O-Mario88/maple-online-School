-- +goose Up
-- A school's books (playbook 11A Tier 2): its chart of accounts kept in sub-categories with parents, a status and a
-- balance brought forward, and the journal entries its bursar writes by hand. A draft can be edited; posting writes
-- it to the immutable ledger (fin_journals, fin_entries) and locks it; a mistake is fixed by a reversing entry.
ALTER TABLE fin_accounts
    ADD COLUMN sub           text        NOT NULL DEFAULT '',
    ADD COLUMN parent_id     bigint      REFERENCES fin_accounts(id),
    ADD COLUMN status        text        NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
    ADD COLUMN description   text        NOT NULL DEFAULT '',
    -- The balance brought forward from before Maple kept the books, on the account's normal side, in minor units.
    ADD COLUMN opening_minor bigint      NOT NULL DEFAULT 0,
    ADD COLUMN is_bank       boolean     NOT NULL DEFAULT false,
    ADD COLUMN created_by    bigint      REFERENCES accounts_user(id),
    ADD COLUMN created_at    timestamptz NOT NULL DEFAULT now(),
    ADD COLUMN updated_at    timestamptz NOT NULL DEFAULT now();

-- Sub-categories a school has named before any account is filed under them.
CREATE TABLE fin_account_groups (
    id        bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    school_id bigint NOT NULL REFERENCES institutions_institution(id),
    kind      text   NOT NULL CHECK (kind IN ('asset', 'liability', 'equity', 'income', 'expense')),
    name      text   NOT NULL,
    UNIQUE (school_id, kind, name)
);

-- What changed in the chart, and who changed it.
CREATE TABLE fin_account_log (
    id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    school_id  bigint NOT NULL REFERENCES institutions_institution(id),
    account_id bigint REFERENCES fin_accounts(id) ON DELETE SET NULL,
    actor_id   bigint REFERENCES accounts_user(id),
    line       text   NOT NULL,
    at         timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX fin_account_log_school_idx ON fin_account_log (school_id, at DESC);

CREATE TABLE fin_manual_entries (
    id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    school_id   bigint  NOT NULL REFERENCES institutions_institution(id),
    number      integer NOT NULL,
    entry_date  date    NOT NULL,
    description text    NOT NULL,
    notes       text    NOT NULL DEFAULT '',
    status      text    NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'posted')),
    recurring   boolean NOT NULL DEFAULT false,
    reverses_id bigint  REFERENCES fin_manual_entries(id),
    created_by  bigint  REFERENCES accounts_user(id),
    created_at  timestamptz NOT NULL DEFAULT now(),
    posted_by   bigint  REFERENCES accounts_user(id),
    posted_at   timestamptz,
    journal_id  bigint  REFERENCES fin_journals(id),
    UNIQUE (school_id, number),
    CHECK ((status = 'posted') = (journal_id IS NOT NULL))
);
CREATE UNIQUE INDEX fin_manual_entries_reverses_idx ON fin_manual_entries (reverses_id) WHERE reverses_id IS NOT NULL;

CREATE TABLE fin_manual_lines (
    id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    entry_id     bigint NOT NULL REFERENCES fin_manual_entries(id) ON DELETE CASCADE,
    account_id   bigint NOT NULL REFERENCES fin_accounts(id),
    debit_minor  bigint NOT NULL DEFAULT 0 CHECK (debit_minor >= 0),
    credit_minor bigint NOT NULL DEFAULT 0 CHECK (credit_minor >= 0),
    CHECK ((debit_minor = 0) <> (credit_minor = 0))
);
CREATE INDEX fin_manual_lines_entry_idx ON fin_manual_lines (entry_id);

-- +goose Down
DROP TABLE fin_manual_lines;
DROP TABLE fin_manual_entries;
DROP TABLE fin_account_log;
DROP TABLE fin_account_groups;
ALTER TABLE fin_accounts
    DROP COLUMN updated_at, DROP COLUMN created_at, DROP COLUMN created_by, DROP COLUMN is_bank, DROP COLUMN opening_minor,
    DROP COLUMN description, DROP COLUMN status, DROP COLUMN parent_id, DROP COLUMN sub;
