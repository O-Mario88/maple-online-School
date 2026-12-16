-- +goose Up
-- Maple's own general ledger (Edwin's ledger spec of 10 Dec 2026, docs/maple-ledger-spec.md; phase 23a). An
-- append-only, double-entry journal in whole shillings: every entry balances by commit, carries its revenue stream
-- and a unique idempotency key, and is corrected only by a reversing entry. Only B2C marketplace entries reach the
-- teacher pools (2100, 2110 and their costs 5100, 5110). Schools' books stay in fin_* (one set per school); this is
-- Maple the company's.

CREATE TABLE chart_of_accounts (
    code         text    PRIMARY KEY CHECK (code ~ '^[0-9]{4}$'),
    name         text    NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 80),
    account_type text    NOT NULL CHECK (account_type IN ('asset', 'liability', 'equity', 'revenue', 'expense')),
    currency     char(3) NOT NULL,
    purpose      text    NOT NULL DEFAULT '',
    -- A sub-ledger account's lines name whose balance they are (a teacher's payable, a school's rebate).
    entity_kind  text    CHECK (entity_kind IN ('teacher', 'school')),
    active       boolean NOT NULL DEFAULT true
);

INSERT INTO chart_of_accounts (code, name, account_type, currency, purpose, entity_kind) VALUES
    ('1000', 'Operating Bank (UGX)', 'asset', 'UGX', 'Local bank deposits and B2B school wire settlements', NULL),
    ('1010', 'Mobile Money Clearing', 'asset', 'UGX', 'Pending MoMo and Airtel gateway settlements', NULL),
    ('1020', 'Web Card Clearing', 'asset', 'UGX', 'Pending card processor settlements', NULL),
    ('1030', 'Apple App Store Receivable', 'asset', 'USD', 'Unsettled iOS in-app purchase proceeds, gross less the App Store commission', NULL),
    ('1040', 'USD Domiciliary Bank', 'asset', 'USD', 'Settled international payouts', NULL),
    ('1050', 'B2B Accounts Receivable', 'asset', 'UGX', 'Open termly invoices billed to partner schools', NULL),
    ('1150', 'Prepaid Gateway Fees', 'asset', 'UGX', 'Upfront MoMo and card fees on Termly Passes, amortized over the term', NULL),
    ('2010', 'Deferred B2C Revenue', 'liability', 'UGX', 'Unearned portion of B2C Termly Passes', NULL),
    ('2020', 'Deferred B2B SaaS Revenue', 'liability', 'UGX', 'Unearned portion of school termly licensing fees', NULL),
    ('2100', 'Teacher Async Pool Liability', 'liability', 'UGX', 'Capped share of B2C net recognized revenue for recorded videos and past papers', NULL),
    ('2110', 'Teacher Live Pool Liability', 'liability', 'UGX', 'Capped share of B2C net recognized revenue for attendance-gated live classes', NULL),
    ('2120', 'Teacher Payable', 'liability', 'UGX', 'Each teacher''s earnings awaiting disbursement', 'teacher'),
    ('2200', 'School Rebate Payable', 'liability', 'UGX', 'Per-student termly rebate owed to schools when Maple collects directly', 'school'),
    ('2300', 'Withholding Tax Payable', 'liability', 'UGX', 'Tax withheld from independent contractor payouts', NULL),
    ('4010', 'B2C Subscription Revenue', 'revenue', 'UGX', 'Recognized gross B2C subscription revenue', NULL),
    ('4020', 'B2B Institutional SaaS Revenue', 'revenue', 'UGX', 'Recognized school portal revenue (no teacher pool)', NULL),
    ('4030', 'Tutoring Commission Revenue', 'revenue', 'UGX', 'Maple''s fee on 1-on-1 tutoring and marking add-ons', NULL),
    ('4900', 'Realized FX Gain / (Loss)', 'revenue', 'UGX', 'Exchange difference when USD receivables settle', NULL),
    ('5010', 'Payment Gateway Fees', 'expense', 'UGX', 'Mobile money and card processing fees', NULL),
    ('5020', 'App Store Commissions', 'expense', 'UGX', 'Apple App Store commission', NULL),
    ('5100', 'Teacher Async Content COGS', 'expense', 'UGX', 'Accrual matching credits to 2100', NULL),
    ('5110', 'Teacher Live Class COGS', 'expense', 'UGX', 'Accrual matching credits to 2110', NULL);

-- One row per calendar month once anything is posted in it. A closing or closed month takes no new entries.
CREATE TABLE accounting_periods (
    period_start date        PRIMARY KEY CHECK (extract(day FROM period_start) = 1),
    status       text        NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'CLOSING', 'CLOSED')),
    changed_at   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE journal_entries (
    id              bigint      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    -- What posted it, so a retried webhook or cron run posts once: momo:{tx}, revrec:{subscription}:{yyyy_mm}, ...
    idempotency_key text        NOT NULL UNIQUE CHECK (length(idempotency_key) BETWEEN 1 AND 200),
    -- SETTLEMENT is cash moving between balance-sheet accounts with no revenue in it (payout batches).
    revenue_stream  text        NOT NULL CHECK (revenue_stream IN ('B2C_MARKETPLACE', 'B2B_INSTITUTIONAL', 'ADDON_TUTORING', 'SETTLEMENT')),
    entry_date      date        NOT NULL,
    description     text        NOT NULL DEFAULT '' CHECK (length(description) <= 300),
    source_type     text        NOT NULL DEFAULT '' CHECK (length(source_type) <= 40),
    source_id       text        NOT NULL DEFAULT '' CHECK (length(source_id) <= 100),
    metadata        jsonb       NOT NULL DEFAULT '{}'::jsonb,
    -- A reversing entry names the entry it undoes; an entry is reversed at most once.
    reverses_id     bigint      UNIQUE REFERENCES journal_entries(id),
    posted_by       bigint      REFERENCES accounts_user(id),
    posted_at       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX journal_entries_date ON journal_entries (entry_date);
CREATE INDEX journal_entries_source ON journal_entries (source_type, source_id);

CREATE TABLE journal_lines (
    id                   bigint  GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    entry_id             bigint  NOT NULL REFERENCES journal_entries(id),
    line_no              int     NOT NULL CHECK (line_no > 0),
    account_code         text    NOT NULL REFERENCES chart_of_accounts(code),
    -- Whole Uganda shillings.
    debit_minor          bigint  NOT NULL DEFAULT 0 CHECK (debit_minor >= 0),
    credit_minor         bigint  NOT NULL DEFAULT 0 CHECK (credit_minor >= 0),
    entity_type          text    CHECK (entity_type IN ('teacher', 'school')),
    entity_id            bigint,
    -- A line on a USD account keeps the USD amount in cents and the rate it was booked at (UGX per USD x 1e6).
    foreign_currency     char(3),
    foreign_amount_minor bigint  CHECK (foreign_amount_minor >= 0),
    fx_rate_micros       bigint  CHECK (fx_rate_micros > 0),
    CHECK ((debit_minor = 0) <> (credit_minor = 0)),
    CHECK ((entity_type IS NULL) = (entity_id IS NULL)),
    CHECK ((foreign_currency IS NULL) = (foreign_amount_minor IS NULL) AND (foreign_currency IS NULL) = (fx_rate_micros IS NULL)),
    UNIQUE (entry_id, line_no)
);
CREATE INDEX journal_lines_account ON journal_lines (account_code, entity_type, entity_id);

-- +goose StatementBegin
-- Every entry balances by the time its transaction commits.
CREATE FUNCTION ledger_check_balanced() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    debits bigint;
    credits bigint;
BEGIN
    SELECT COALESCE(sum(debit_minor), 0), COALESCE(sum(credit_minor), 0) INTO debits, credits
    FROM journal_lines WHERE entry_id = NEW.entry_id;
    IF debits <> credits THEN
        RAISE EXCEPTION 'journal entry % does not balance (debits %, credits %)', NEW.entry_id, debits, credits
            USING ERRCODE = '23514';
    END IF;
    RETURN NULL;
END;
$$;
-- +goose StatementEnd
CREATE CONSTRAINT TRIGGER journal_lines_balanced AFTER INSERT ON journal_lines
    DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION ledger_check_balanced();

-- +goose StatementBegin
-- A line keeps its stream's rules: only B2C marketplace entries touch the teacher pools, a sub-ledger account names
-- whose balance it is, and a foreign-currency account keeps the foreign amount and rate.
CREATE FUNCTION ledger_check_line() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    stream text;
    account chart_of_accounts%ROWTYPE;
BEGIN
    SELECT revenue_stream INTO stream FROM journal_entries WHERE id = NEW.entry_id;
    SELECT * INTO account FROM chart_of_accounts WHERE code = NEW.account_code;
    IF NEW.account_code IN ('2100', '2110', '5100', '5110') AND stream <> 'B2C_MARKETPLACE' THEN
        RAISE EXCEPTION 'only B2C marketplace entries reach the teacher pools (account %, stream %)', NEW.account_code, stream
            USING ERRCODE = '23514';
    END IF;
    IF NOT account.active THEN
        RAISE EXCEPTION 'account % is closed', NEW.account_code USING ERRCODE = '23514';
    END IF;
    IF account.entity_kind IS NOT NULL AND (NEW.entity_type IS DISTINCT FROM account.entity_kind OR NEW.entity_id IS NULL) THEN
        RAISE EXCEPTION 'account % lines name the % they belong to', NEW.account_code, account.entity_kind USING ERRCODE = '23514';
    END IF;
    IF account.currency <> 'UGX' AND NEW.foreign_currency IS DISTINCT FROM account.currency THEN
        RAISE EXCEPTION 'account % lines keep the % amount and rate', NEW.account_code, account.currency USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END;
$$;
-- +goose StatementEnd
CREATE TRIGGER journal_lines_rules BEFORE INSERT ON journal_lines FOR EACH ROW EXECUTE FUNCTION ledger_check_line();

-- +goose StatementBegin
-- No entry is dated in a month that is closing or closed.
CREATE FUNCTION ledger_check_period() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF EXISTS (SELECT 1 FROM accounting_periods
               WHERE period_start = date_trunc('month', NEW.entry_date)::date AND status <> 'OPEN') THEN
        RAISE EXCEPTION 'the accounting period of % is locked', NEW.entry_date USING ERRCODE = '55000';
    END IF;
    RETURN NEW;
END;
$$;
-- +goose StatementEnd
CREATE TRIGGER journal_entries_period BEFORE INSERT ON journal_entries FOR EACH ROW EXECUTE FUNCTION ledger_check_period();

-- Posted rows never change (fin_immutable, migration 00003: only an explicit test purge may delete).
CREATE TRIGGER journal_entries_immutable BEFORE UPDATE OR DELETE ON journal_entries
    FOR EACH ROW EXECUTE FUNCTION fin_immutable();
CREATE TRIGGER journal_lines_immutable BEFORE UPDATE OR DELETE ON journal_lines
    FOR EACH ROW EXECUTE FUNCTION fin_immutable();

-- +goose Down
DROP TABLE journal_lines;
DROP TABLE journal_entries;
DROP FUNCTION ledger_check_period();
DROP FUNCTION ledger_check_line();
DROP FUNCTION ledger_check_balanced();
DROP TABLE accounting_periods;
DROP TABLE chart_of_accounts;
