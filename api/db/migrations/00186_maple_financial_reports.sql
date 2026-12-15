-- +goose Up
-- Maple Command › Finance › Platform Financial Reports (/command/finance/reports):
-- audit register of generated financial statements built from the Corporate General Ledger,
-- recording the FNV-1a ledger checksum, entry count, headline figure and admin who generated each.
-- Prior-year comparatives and YTD cash-flow classifications live in maple_brought_forward
-- under page = 'reports'.

CREATE TABLE maple_financial_reports (
    id              bigserial PRIMARY KEY,
    report_no       text   NOT NULL UNIQUE CHECK (report_no ~ '^RPT-[0-9]{4}-[0-9]{4}$'),
    kind            text   NOT NULL CHECK (kind IN ('Profit & Loss', 'Balance Sheet', 'Cash Flow', 'Changes in Equity', 'General Ledger')),
    period_label    text   NOT NULL CHECK (char_length(period_label) BETWEEN 1 AND 80),
    format          text   NOT NULL CHECK (format IN ('PDF (signed)', 'Excel (XLSX)')),
    generated_by    text   NOT NULL CHECK (char_length(generated_by) BETWEEN 1 AND 120),
    by_user_id      bigint REFERENCES accounts_user(id) ON DELETE SET NULL,
    entries_count   int    NOT NULL CHECK (entries_count >= 0),
    ledger_checksum text   NOT NULL CHECK (char_length(ledger_checksum) BETWEEN 1 AND 32),
    headline_ugx    bigint NOT NULL,
    generated_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX maple_financial_reports_at ON maple_financial_reports (generated_at DESC, id DESC);

-- +goose Down
DROP TABLE IF EXISTS maple_financial_reports;
