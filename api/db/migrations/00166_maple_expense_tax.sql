-- +goose Up
-- Each of Maple's bills keeps its tax evidence and treatment (Edwin, 12 Dec 2026 18:34Z; the audit and tax spec,
-- section 6): the supplier's TIN, the EFRIS fiscal document number (FDN) of its e-invoice or e-receipt, whether the
-- supplier must issue one, and the treatment a second admin confirms. The corporate tax bridge adds back the
-- non-deductible ones: anything not deductible by its treatment, a payment above UGX 5,000,000 to a supplier without
-- a TIN, and a bill from an EFRIS-bound supplier without its FDN; donations above 5% of chargeable income.
ALTER TABLE maple_expenses
    ADD COLUMN supplier_tin    text        NOT NULL DEFAULT '' CHECK (supplier_tin = '' OR supplier_tin ~ '^[0-9]{10}$'),
    ADD COLUMN efris_fdn       text        NOT NULL DEFAULT '' CHECK (efris_fdn = '' OR efris_fdn ~ '^[A-Za-z0-9-]{6,40}$'),
    ADD COLUMN efris_bound     boolean     NOT NULL DEFAULT false,
    ADD COLUMN tax_treatment   text        NOT NULL DEFAULT 'deductible' CHECK (tax_treatment IN ('deductible', 'capital', 'private',
        'entertainment', 'fines_penalties', 'income_tax', 'donation', 'reserve_recoverable')),
    ADD COLUMN tax_note        text        NOT NULL DEFAULT '' CHECK (length(tax_note) <= 300),
    ADD COLUMN tax_reviewed_by bigint      REFERENCES accounts_user(id) ON DELETE SET NULL,
    ADD COLUMN tax_reviewed_at timestamptz;

-- +goose Down
ALTER TABLE maple_expenses DROP COLUMN supplier_tin, DROP COLUMN efris_fdn, DROP COLUMN efris_bound, DROP COLUMN tax_treatment,
    DROP COLUMN tax_note, DROP COLUMN tax_reviewed_by, DROP COLUMN tax_reviewed_at;
