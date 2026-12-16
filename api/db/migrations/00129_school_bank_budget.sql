-- +goose Up
-- A school's bank statements, reconciled against its books, and its budget for a term.
-- A statement is one month of one bank account as the bank reports it: its closing balance and its lines, money in
-- positive and money out negative. Reconciling links each line to the ledger entry on that account it matches, so a
-- line left unmatched is money the bank shows that the books don't yet.
CREATE TABLE fin_bank_statements (
    id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    school_id     bigint      NOT NULL REFERENCES institutions_institution(id),
    account_id    bigint      NOT NULL REFERENCES fin_accounts(id),
    -- The first day of the statement's month.
    month         date        NOT NULL CHECK (extract(day FROM month) = 1),
    -- The bank's own name for the account, as the statement gives it.
    label         text        NOT NULL CHECK (length(label) BETWEEN 1 AND 120),
    closing_minor bigint      NOT NULL,
    created_by    bigint      REFERENCES accounts_user(id),
    created_at    timestamptz NOT NULL DEFAULT now(),
    reconciled_at timestamptz,
    UNIQUE (school_id, account_id, month)
);

CREATE TABLE fin_bank_lines (
    id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    statement_id bigint NOT NULL REFERENCES fin_bank_statements(id) ON DELETE CASCADE,
    line_date    date   NOT NULL,
    description  text   NOT NULL DEFAULT '',
    amount_minor bigint NOT NULL CHECK (amount_minor <> 0),
    entry_id     bigint REFERENCES fin_entries(id)
);
CREATE INDEX fin_bank_lines_statement_idx ON fin_bank_lines (statement_id);
CREATE UNIQUE INDEX fin_bank_lines_entry_idx ON fin_bank_lines (entry_id) WHERE entry_id IS NOT NULL;

-- What the school plans to spend from each expense account in a term.
CREATE TABLE fin_budgets (
    school_id    bigint NOT NULL REFERENCES institutions_institution(id),
    term_id      bigint NOT NULL REFERENCES scheduling_academicterm(id) ON DELETE CASCADE,
    account_id   bigint NOT NULL REFERENCES fin_accounts(id),
    amount_minor bigint NOT NULL CHECK (amount_minor >= 0),
    PRIMARY KEY (school_id, term_id, account_id)
);

-- +goose Down
DROP TABLE fin_budgets;
DROP TABLE fin_bank_lines;
DROP TABLE fin_bank_statements;
