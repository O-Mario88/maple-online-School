-- +goose Up
-- Maple withholds tax on a bill for a person's services (the audit and tax spec, section 6.1; Edwin, 13 Dec 2026):
-- the bill's tax review, by an admin other than its recorder, sets whom it pays (a resident individual or company at
-- 6% of the VAT-exclusive amount, a non-resident at 15% final, or a supplier on URA's exemption list), and payment
-- keeps the tax back in 2300 or 2305. Each such bill is a row of the monthly WHT return beside the teachers' payouts.
ALTER TABLE maple_expenses
    ADD COLUMN withholding             text    NOT NULL DEFAULT ''
        CHECK (withholding IN ('', 'RESIDENT_INDIVIDUAL', 'RESIDENT_COMPANY', 'NON_RESIDENT', 'URA_WHT_EXEMPT')),
    ADD COLUMN supplier_vat_registered boolean NOT NULL DEFAULT false,
    ADD CONSTRAINT maple_expenses_wht_vat CHECK (NOT supplier_vat_registered OR withholding IN ('', 'RESIDENT_COMPANY')),
    ADD CONSTRAINT maple_expenses_wht_tin CHECK (withholding NOT IN ('RESIDENT_INDIVIDUAL', 'RESIDENT_COMPANY', 'URA_WHT_EXEMPT') OR supplier_tin <> '');

ALTER TABLE wht_ledgers
    ALTER COLUMN teacher_id DROP NOT NULL,
    ADD COLUMN expense_ref text REFERENCES maple_expenses(ref),
    ADD COLUMN payee_name  text NOT NULL DEFAULT '' CHECK (length(payee_name) <= 200),
    ADD CONSTRAINT wht_ledgers_one_payee CHECK ((teacher_id IS NULL) <> (expense_ref IS NULL));
CREATE INDEX wht_ledgers_expense ON wht_ledgers (expense_ref) WHERE expense_ref IS NOT NULL;

-- +goose StatementBegin
CREATE OR REPLACE FUNCTION wht_ledger_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        IF current_setting('maple.ledger_purge', true) = 'on' THEN
            RETURN OLD;
        END IF;
        RAISE EXCEPTION 'WHT ledger rows are never deleted' USING ERRCODE = '42501';
    END IF;
    IF (NEW.id, NEW.entry_key, NEW.teacher_id, NEW.expense_ref, NEW.payee_name, NEW.paid_on, NEW.tax_month, NEW.classification,
        NEW.tin, NEW.gross_ugx, NEW.vat_ugx, NEW.base_ugx, NEW.rate_bp, NEW.wht_ugx, NEW.net_ugx, NEW.account_code, NEW.created_at)
       IS DISTINCT FROM (OLD.id, OLD.entry_key, OLD.teacher_id, OLD.expense_ref, OLD.payee_name, OLD.paid_on, OLD.tax_month,
        OLD.classification, OLD.tin, OLD.gross_ugx, OLD.vat_ugx, OLD.base_ugx, OLD.rate_bp, OLD.wht_ugx, OLD.net_ugx,
        OLD.account_code, OLD.created_at) THEN
        RAISE EXCEPTION 'a WHT ledger row changes only to lock its month or record its remittance' USING ERRCODE = '42501';
    END IF;
    IF OLD.locked_at IS NOT NULL AND NEW.locked_at IS DISTINCT FROM OLD.locked_at THEN
        RAISE EXCEPTION 'a WHT ledger row is locked once' USING ERRCODE = '42501';
    END IF;
    IF OLD.remitted_at IS NOT NULL AND (NEW.remitted_at, NEW.ura_prn) IS DISTINCT FROM (OLD.remitted_at, OLD.ura_prn) THEN
        RAISE EXCEPTION 'a WHT ledger row''s remittance is recorded once' USING ERRCODE = '42501';
    END IF;
    IF NEW.remitted_at IS NOT NULL AND (NEW.locked_at IS NULL OR NEW.ura_prn IS NULL OR btrim(NEW.ura_prn) = '') THEN
        RAISE EXCEPTION 'a WHT ledger row is remitted only after its month is locked, with its PRN' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END;
$$;
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
CREATE OR REPLACE FUNCTION wht_ledger_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        IF current_setting('maple.ledger_purge', true) = 'on' THEN
            RETURN OLD;
        END IF;
        RAISE EXCEPTION 'WHT ledger rows are never deleted' USING ERRCODE = '42501';
    END IF;
    IF (NEW.id, NEW.entry_key, NEW.teacher_id, NEW.paid_on, NEW.tax_month, NEW.classification, NEW.tin, NEW.gross_ugx,
        NEW.vat_ugx, NEW.base_ugx, NEW.rate_bp, NEW.wht_ugx, NEW.net_ugx, NEW.account_code, NEW.created_at)
       IS DISTINCT FROM (OLD.id, OLD.entry_key, OLD.teacher_id, OLD.paid_on, OLD.tax_month, OLD.classification, OLD.tin,
        OLD.gross_ugx, OLD.vat_ugx, OLD.base_ugx, OLD.rate_bp, OLD.wht_ugx, OLD.net_ugx, OLD.account_code, OLD.created_at) THEN
        RAISE EXCEPTION 'a WHT ledger row changes only to lock its month or record its remittance' USING ERRCODE = '42501';
    END IF;
    IF OLD.locked_at IS NOT NULL AND NEW.locked_at IS DISTINCT FROM OLD.locked_at THEN
        RAISE EXCEPTION 'a WHT ledger row is locked once' USING ERRCODE = '42501';
    END IF;
    IF OLD.remitted_at IS NOT NULL AND (NEW.remitted_at, NEW.ura_prn) IS DISTINCT FROM (OLD.remitted_at, OLD.ura_prn) THEN
        RAISE EXCEPTION 'a WHT ledger row''s remittance is recorded once' USING ERRCODE = '42501';
    END IF;
    IF NEW.remitted_at IS NOT NULL AND (NEW.locked_at IS NULL OR NEW.ura_prn IS NULL OR btrim(NEW.ura_prn) = '') THEN
        RAISE EXCEPTION 'a WHT ledger row is remitted only after its month is locked, with its PRN' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END;
$$;
-- +goose StatementEnd
DROP INDEX wht_ledgers_expense;
ALTER TABLE wht_ledgers DROP CONSTRAINT wht_ledgers_one_payee, DROP COLUMN payee_name, DROP COLUMN expense_ref,
    ALTER COLUMN teacher_id SET NOT NULL;
ALTER TABLE maple_expenses DROP CONSTRAINT maple_expenses_wht_tin, DROP CONSTRAINT maple_expenses_wht_vat,
    DROP COLUMN supplier_vat_registered, DROP COLUMN withholding;
