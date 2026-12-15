-- +goose Up
-- Maple Command › Finance › Tax & Compliance:
-- stores Uganda VAT/WHT/DST tax transactions with URA eFRIS submission state, tax return filing
-- calendar, monthly tax collection trend, statutory exemptions & zero-rated schedule, and tax
-- compliance audit trail. Monthly breakdown totals live in maple_brought_forward (page = 'tax').

CREATE TABLE maple_tax_transactions (
    id            BIGSERIAL PRIMARY KEY,
    txn_no        INT NOT NULL UNIQUE,
    ref_id        TEXT NOT NULL UNIQUE,
    txn_date      TEXT NOT NULL,
    invoice_no    TEXT NOT NULL,
    customer      TEXT NOT NULL,
    kind          TEXT NOT NULL CHECK (kind IN ('Institution', 'Individual')),
    txn_type      TEXT NOT NULL,
    taxable       BIGINT NOT NULL CHECK (taxable >= 0),
    tax_type      TEXT NOT NULL CHECK (tax_type IN ('VAT', 'WHT', 'DST')),
    method        TEXT NOT NULL,
    notes         TEXT NOT NULL DEFAULT '',
    efris_status  TEXT NOT NULL CHECK (efris_status IN ('Submitted', 'Pending', 'Failed')),
    efris_receipt TEXT
);

CREATE TABLE maple_tax_filings (
    id         BIGSERIAL PRIMARY KEY,
    filing_id  TEXT NOT NULL UNIQUE,
    title      TEXT NOT NULL,
    due_date   TEXT NOT NULL,
    done       BOOLEAN NOT NULL DEFAULT FALSE,
    filed_on   TEXT NOT NULL DEFAULT '',
    sort_order INT NOT NULL DEFAULT 0
);

CREATE TABLE maple_tax_trend (
    month_order    INT PRIMARY KEY CHECK (month_order >= 1),
    label          TEXT NOT NULL,
    vat_millions   DOUBLE PRECISION NOT NULL,
    wht_millions   DOUBLE PRECISION NOT NULL,
    other_millions DOUBLE PRECISION NOT NULL
);

-- maple_tax_exemptions is created by an earlier migration of the school and finance pages.

-- maple_tax_audit is created by an earlier migration of the school and finance pages.

-- +goose Down
DROP TABLE IF EXISTS maple_tax_trend;
DROP TABLE IF EXISTS maple_tax_filings;
DROP TABLE IF EXISTS maple_tax_transactions;
