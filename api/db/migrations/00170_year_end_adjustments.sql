-- +goose Up
-- The fiscal year's close (the audit and tax spec, Tier 3; phase 27k). Year-end adjustments (accruals, cut-off,
-- revaluation, and the external auditor's agreed AUDIT_ADJUSTMENT entries) are proposed by one admin and approved by
-- another; approval posts them dated the year's last day, 30 June, into the closed June through a transaction-local
-- setting only the ledger sets. Once a year is AUDITED_LOCKED nothing more is dated in it.
INSERT INTO chart_of_accounts (code, name, account_type, currency, purpose, entity_kind) VALUES
    ('2400', 'Accrued Expenses', 'liability', 'UGX', 'Costs incurred by the year''s end and not yet billed, accrued by year-end adjustment', NULL)
ON CONFLICT (code) DO NOTHING;

CREATE TABLE fiscal_years (
    year_start  date        PRIMARY KEY CHECK (extract(month FROM year_start) = 7 AND extract(day FROM year_start) = 1),
    fiscal_year text        NOT NULL UNIQUE,
    status      text        NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'AUDITED_LOCKED')),
    locked_by   bigint      REFERENCES accounts_user(id),
    locked_at   timestamptz,
    report_name text        NOT NULL DEFAULT '',
    report_sha256 text      NOT NULL DEFAULT '' CHECK (report_sha256 = '' OR report_sha256 ~ '^[0-9a-f]{64}$')
);

CREATE TABLE year_end_adjustments (
    id          bigint      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    year_start  date        NOT NULL CHECK (extract(month FROM year_start) = 7 AND extract(day FROM year_start) = 1),
    kind        text        NOT NULL CHECK (kind IN ('CLOSING', 'AUDIT_ADJUSTMENT')),
    description text        NOT NULL CHECK (length(description) BETWEEN 1 AND 300),
    lines       jsonb       NOT NULL CHECK (jsonb_typeof(lines) = 'array' AND jsonb_array_length(lines) BETWEEN 2 AND 20),
    status      text        NOT NULL DEFAULT 'Proposed' CHECK (status IN ('Proposed', 'Approved', 'Rejected')),
    proposed_by bigint      NOT NULL REFERENCES accounts_user(id),
    proposed_at timestamptz NOT NULL DEFAULT now(),
    decided_by  bigint      REFERENCES accounts_user(id),
    decided_at  timestamptz,
    note        text        NOT NULL DEFAULT '' CHECK (length(note) <= 300),
    entry_key   text        UNIQUE REFERENCES journal_entries(idempotency_key),
    CHECK ((status = 'Proposed') = (decided_by IS NULL)),
    CHECK ((decided_by IS NULL) = (decided_at IS NULL)),
    CHECK ((status = 'Approved') = (entry_key IS NOT NULL)),
    CONSTRAINT year_end_adjustments_two_people CHECK (decided_by IS NULL OR decided_by <> proposed_by)
);

-- +goose StatementBegin
CREATE OR REPLACE FUNCTION ledger_check_period() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    fy_start date := make_date(extract(year FROM NEW.entry_date)::int - CASE WHEN extract(month FROM NEW.entry_date) < 7 THEN 1 ELSE 0 END, 7, 1);
BEGIN
    IF EXISTS (SELECT 1 FROM fiscal_years f WHERE f.year_start = fy_start AND f.status = 'AUDITED_LOCKED') THEN
        RAISE EXCEPTION 'the fiscal year holding % is audited and locked', NEW.entry_date USING ERRCODE = '55000';
    END IF;
    IF EXISTS (SELECT 1 FROM accounting_periods
               WHERE period_start = date_trunc('month', NEW.entry_date)::date AND status <> 'OPEN') THEN
        IF current_setting('maple.year_end_adjustment', true) = 'on' AND to_char(NEW.entry_date, 'MM-DD') = '06-30' THEN
            RETURN NEW;
        END IF;
        RAISE EXCEPTION 'the accounting period of % is locked', NEW.entry_date USING ERRCODE = '55000';
    END IF;
    RETURN NEW;
END;
$$;
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
CREATE OR REPLACE FUNCTION ledger_check_period() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF EXISTS (SELECT 1 FROM accounting_periods
               WHERE period_start = date_trunc('month', NEW.entry_date)::date AND status <> 'OPEN') THEN
        RAISE EXCEPTION 'the accounting period of % is locked', NEW.entry_date USING ERRCODE = '55000';
    END IF;
    RETURN NEW;
END;
$$;
-- +goose StatementEnd
DROP TABLE year_end_adjustments;
DROP TABLE fiscal_years;
