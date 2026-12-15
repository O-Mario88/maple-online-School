-- +goose Up
-- Maple Command › Finance › Corporate General Ledger (/command/finance/accounting):
-- Maple's own double-entry corporate books (MAPLE-CORP), completely separate from school ledgers.
-- Holds the chart of accounts, immutable posted journals and lines, approval-gated financial
-- periods, and bank reconciliation items.

CREATE TABLE maple_gl_accounts (
    code         text PRIMARY KEY CHECK (code ~ '^[0-9]{4}$'),
    name         text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 120),
    account_type text NOT NULL CHECK (account_type IN ('Asset', 'Liability', 'Equity', 'Income', 'Expense')),
    sub_type     text NOT NULL DEFAULT '' CHECK (char_length(sub_type) <= 60),
    status       text NOT NULL DEFAULT 'Active' CHECK (status IN ('Active', 'Inactive')),
    position     int  NOT NULL DEFAULT 0
);

CREATE TABLE maple_gl_entries (
    id                 bigserial PRIMARY KEY,
    journal_no         text NOT NULL UNIQUE CHECK (journal_no ~ '^JRN-[0-9]{6}$'),
    entry_date         date NOT NULL,
    description        text NOT NULL CHECK (char_length(description) BETWEEN 1 AND 300),
    source             text NOT NULL CHECK (source IN ('Opening', 'Subscriptions', 'Payables', 'Expenses', 'Payroll', 'Auto', 'Manual', 'Bank')),
    source_route       text NOT NULL DEFAULT '' CHECK (char_length(source_route) <= 120),
    status             text NOT NULL CHECK (status IN ('Draft', 'Posted', 'Reversing')),
    created_by         text NOT NULL CHECK (char_length(created_by) BETWEEN 1 AND 120),
    posted_by          text NOT NULL DEFAULT '' CHECK (char_length(posted_by) <= 120),
    posted_at          date,
    reversed_by        text NOT NULL DEFAULT '' CHECK (char_length(reversed_by) <= 20),
    reverses           text NOT NULL DEFAULT '' CHECK (char_length(reverses) <= 20),
    created_by_user_id bigint REFERENCES accounts_user(id) ON DELETE SET NULL,
    created_at         timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX maple_gl_entries_date ON maple_gl_entries (entry_date DESC, journal_no DESC);

CREATE TABLE maple_gl_lines (
    id           bigserial PRIMARY KEY,
    entry_id     bigint NOT NULL REFERENCES maple_gl_entries(id) ON DELETE CASCADE,
    account_code text   NOT NULL REFERENCES maple_gl_accounts(code),
    debit_ugx    bigint NOT NULL DEFAULT 0 CHECK (debit_ugx >= 0),
    credit_ugx   bigint NOT NULL DEFAULT 0 CHECK (credit_ugx >= 0),
    position     int    NOT NULL DEFAULT 0,
    CHECK ((debit_ugx > 0 AND credit_ugx = 0) OR (credit_ugx > 0 AND debit_ugx = 0))
);
CREATE INDEX maple_gl_lines_entry ON maple_gl_lines (entry_id, position ASC, id ASC);

CREATE TABLE maple_gl_periods (
    id           bigserial PRIMARY KEY,
    name         text NOT NULL UNIQUE CHECK (char_length(name) BETWEEN 1 AND 40),
    starts_on    date NOT NULL,
    ends_on      date NOT NULL CHECK (ends_on >= starts_on),
    status       text NOT NULL CHECK (status IN ('Open', 'Closing', 'Closed')),
    requested_by text NOT NULL DEFAULT '' CHECK (char_length(requested_by) <= 120),
    closed_by    text NOT NULL DEFAULT '' CHECK (char_length(closed_by) <= 120),
    position     int  NOT NULL DEFAULT 0
);
CREATE INDEX maple_gl_periods_order ON maple_gl_periods (position ASC, starts_on ASC);

CREATE TABLE maple_gl_bank_items (
    id              bigserial PRIMARY KEY,
    code            text    NOT NULL UNIQUE CHECK (char_length(code) BETWEEN 1 AND 40),
    description     text    NOT NULL CHECK (char_length(description) BETWEEN 1 AND 200),
    amount_ugx      bigint  NOT NULL CHECK (amount_ugx <> 0),
    booked          boolean NOT NULL DEFAULT false,
    booked_entry_id bigint  REFERENCES maple_gl_entries(id) ON DELETE SET NULL,
    position        int     NOT NULL DEFAULT 0
);

-- +goose Down
DROP TABLE IF EXISTS maple_gl_bank_items;
DROP TABLE IF EXISTS maple_gl_periods;
DROP TABLE IF EXISTS maple_gl_lines;
DROP TABLE IF EXISTS maple_gl_entries;
DROP TABLE IF EXISTS maple_gl_accounts;
