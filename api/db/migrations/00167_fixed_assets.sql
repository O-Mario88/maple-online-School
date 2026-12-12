-- +goose Up
-- Maple's fixed asset register (Edwin, 12 Dec 2026 18:34Z; the audit and tax spec, section 6.3). Equipment enters
-- from a paid bill, the voucher being its evidence: one admin proposes it with its tax class and book life, and
-- another approves (maker-checker), which moves the bill's cost from its expense account to 1600. The books
-- depreciate it straight-line by month (Dr 5140, Cr 1605); tax gives wear and tear on pooled reducing balance by class
-- (s. 27: class 1 computers 40%, class 2 plant and machinery for farming, manufacturing and mining 30%, class 3
-- everything else 20%).
INSERT INTO chart_of_accounts (code, name, account_type, currency, purpose, entity_kind) VALUES
    ('1600', 'Equipment & Fixed Assets', 'asset', 'UGX', 'Maple''s equipment at cost, capitalised from paid bills', NULL),
    ('1605', 'Accumulated Depreciation — Equipment', 'asset', 'UGX', 'Contra-asset: monthly straight-line depreciation of 1600', NULL),
    ('5140', 'Depreciation', 'expense', 'UGX', 'The month''s straight-line depreciation of Maple''s equipment (1600)', NULL)
ON CONFLICT (code) DO NOTHING;

CREATE TABLE fixed_assets (
    id                 bigint      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    expense_id         bigint      NOT NULL UNIQUE REFERENCES maple_expenses(id),
    description        text        NOT NULL CHECK (length(description) BETWEEN 1 AND 160),
    tax_class          smallint    NOT NULL CHECK (tax_class IN (1, 2, 3)),
    cost_ugx           bigint      NOT NULL CHECK (cost_ugx > 0),
    book_life_months   integer     NOT NULL CHECK (book_life_months BETWEEN 12 AND 600),
    in_use_on          date        NOT NULL,
    status             text        NOT NULL DEFAULT 'Proposed' CHECK (status IN ('Proposed', 'Active', 'Rejected')),
    proposed_by        bigint      NOT NULL REFERENCES accounts_user(id),
    proposed_at        timestamptz NOT NULL DEFAULT now(),
    approved_by        bigint      REFERENCES accounts_user(id),
    approved_at        timestamptz,
    decision_note      text        NOT NULL DEFAULT '' CHECK (length(decision_note) <= 300),
    entry_key          text        UNIQUE REFERENCES journal_entries(idempotency_key),
    depreciated_months integer     NOT NULL DEFAULT 0 CHECK (depreciated_months >= 0 AND depreciated_months <= book_life_months),
    CHECK ((status = 'Proposed') = (approved_by IS NULL)),
    CHECK ((approved_by IS NULL) = (approved_at IS NULL)),
    CHECK ((status = 'Active') = (entry_key IS NOT NULL)),
    CHECK (status = 'Active' OR depreciated_months = 0),
    CONSTRAINT fixed_assets_two_people CHECK (approved_by IS NULL OR approved_by <> proposed_by)
);
CREATE INDEX fixed_assets_to_depreciate ON fixed_assets (in_use_on) WHERE status = 'Active';

-- +goose Down
DROP TABLE fixed_assets;
DELETE FROM chart_of_accounts WHERE code IN ('1600', '1605', '5140') AND NOT EXISTS (SELECT 1 FROM journal_lines WHERE account_code IN ('1600', '1605', '5140'));
