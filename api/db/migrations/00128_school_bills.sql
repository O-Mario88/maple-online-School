-- +goose Up
-- A school's vendor bills (Accounts Payable). A bill is recorded as a draft or sent for approval (pending);
-- approving it posts the expense against the school's Accounts Payable account, and paying it clears that from the
-- bank. Both postings go to the immutable ledger (fin_journals, fin_entries), so a bill's money is never edited.
ALTER TABLE fin_accounts DROP CONSTRAINT fin_accounts_role_check;
ALTER TABLE fin_accounts ADD CONSTRAINT fin_accounts_role_check
    CHECK (role IN ('cash', 'bank', 'mobile', 'card', 'receivable', 'fee_income', 'bursary', 'payable'));

CREATE TABLE fin_bills (
    id                 bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    school_id          bigint      NOT NULL REFERENCES institutions_institution(id),
    number             integer     NOT NULL,
    vendor             text        NOT NULL CHECK (length(vendor) BETWEEN 1 AND 200),
    description        text        NOT NULL DEFAULT '',
    -- The expense the bill is for.
    account_id         bigint      NOT NULL REFERENCES fin_accounts(id),
    amount_minor       bigint      NOT NULL CHECK (amount_minor > 0),
    bill_date          date        NOT NULL,
    due_on             date        NOT NULL,
    status             text        NOT NULL DEFAULT 'pending' CHECK (status IN ('draft', 'pending', 'approved', 'paid')),
    created_by         bigint      REFERENCES accounts_user(id),
    created_at         timestamptz NOT NULL DEFAULT now(),
    approved_by        bigint      REFERENCES accounts_user(id),
    approved_at        timestamptz,
    approve_journal_id bigint      REFERENCES fin_journals(id),
    paid_by            bigint      REFERENCES accounts_user(id),
    paid_at            timestamptz,
    pay_journal_id     bigint      REFERENCES fin_journals(id),
    UNIQUE (school_id, number),
    CHECK ((status IN ('approved', 'paid')) = (approve_journal_id IS NOT NULL)),
    CHECK ((status = 'paid') = (pay_journal_id IS NOT NULL))
);
CREATE INDEX fin_bills_school_idx ON fin_bills (school_id, status, due_on);

-- +goose Down
DROP TABLE fin_bills;
UPDATE fin_accounts SET role = NULL WHERE role = 'payable';
ALTER TABLE fin_accounts DROP CONSTRAINT fin_accounts_role_check;
ALTER TABLE fin_accounts ADD CONSTRAINT fin_accounts_role_check
    CHECK (role IN ('cash', 'bank', 'mobile', 'card', 'receivable', 'fee_income', 'bursary'));
