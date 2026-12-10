-- +goose Up
-- Expenses and other income (spec part H §39–40).
-- An expense is recorded with its category (an expense account), payee or supplier, department, campus, paying
-- account and receipt. At or above the school's approval threshold it needs an approval from someone other than its
-- writer; approval only records that authorization. Posting is a separate step that writes one ledger journal (the
-- expense debited, the paying account credited). A monthly expense may be repeated.
CREATE TABLE fin_expenses (
    id             bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    school_id      bigint      NOT NULL REFERENCES institutions_institution(id),
    number         integer     NOT NULL,
    spent_on       date        NOT NULL,
    account_id     bigint      NOT NULL REFERENCES fin_accounts(id),
    description    text        NOT NULL DEFAULT '' CHECK (length(description) <= 500),
    amount_minor   bigint      NOT NULL CHECK (amount_minor > 0),
    method         text        NOT NULL CHECK (method IN ('cash', 'bank', 'mobile_money', 'cheque', 'card')),
    paid_from      bigint      NOT NULL REFERENCES fin_accounts(id),
    supplier_id    bigint      REFERENCES fin_suppliers(id),
    payee          text        NOT NULL DEFAULT '' CHECK (length(payee) <= 200),
    department     text        NOT NULL DEFAULT '' CHECK (length(department) <= 100),
    campus         text        NOT NULL DEFAULT '' CHECK (length(campus) <= 100),
    repeat         text        NOT NULL DEFAULT '' CHECK (repeat IN ('', 'monthly')),
    status         text        NOT NULL DEFAULT 'pending' CHECK (status IN ('draft', 'pending', 'approved', 'rejected', 'posted')),
    receipt_name   text,
    receipt_type   text,
    receipt_size   integer     CHECK (receipt_size BETWEEN 1 AND 10485760),
    receipt_key    text,
    created_by     bigint      REFERENCES accounts_user(id),
    created_at     timestamptz NOT NULL DEFAULT now(),
    approved_by    bigint      REFERENCES accounts_user(id),
    approved_at    timestamptz,
    rejected_by    bigint      REFERENCES accounts_user(id),
    rejected_at    timestamptz,
    rejection      text        NOT NULL DEFAULT '',
    posted_by      bigint      REFERENCES accounts_user(id),
    posted_at      timestamptz,
    journal_id     bigint      REFERENCES fin_journals(id),
    UNIQUE (school_id, number),
    CHECK ((status = 'posted') = (journal_id IS NOT NULL)),
    CHECK ((receipt_key IS NULL) = (receipt_name IS NULL))
);
CREATE INDEX fin_expenses_school ON fin_expenses (school_id, number DESC);

-- Income other than fees: credited to an income account (never a liability or equity, so loans, transfers and
-- refundable deposits can't pass as income) and received into a cash, bank or Mobile Money account, posted at once.
-- Like the journal it writes, it is never changed or deleted.
CREATE TABLE fin_income (
    id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    school_id    bigint      NOT NULL REFERENCES institutions_institution(id),
    number       integer     NOT NULL,
    received_on  date        NOT NULL,
    account_id   bigint      NOT NULL REFERENCES fin_accounts(id),
    source       text        NOT NULL CHECK (source IN ('donation', 'grant', 'fundraising', 'facility_rental', 'transport',
                                                        'uniform_sales', 'book_sales', 'other')),
    payer        text        NOT NULL CHECK (length(payer) BETWEEN 1 AND 200),
    description  text        NOT NULL DEFAULT '' CHECK (length(description) <= 500),
    amount_minor bigint      NOT NULL CHECK (amount_minor > 0),
    received_in  bigint      NOT NULL REFERENCES fin_accounts(id),
    reference    text        NOT NULL DEFAULT '' CHECK (length(reference) <= 80),
    restricted   boolean     NOT NULL DEFAULT false,
    journal_id   bigint      NOT NULL REFERENCES fin_journals(id),
    created_by   bigint      REFERENCES accounts_user(id),
    created_at   timestamptz NOT NULL DEFAULT now(),
    UNIQUE (school_id, number)
);
CREATE TRIGGER fin_income_immutable BEFORE UPDATE OR DELETE ON fin_income
    FOR EACH ROW EXECUTE FUNCTION fin_immutable();

-- +goose Down
DROP TABLE fin_income;
DROP TABLE fin_expenses;
