-- +goose Up
-- The monthly WHT cycle (Edwin's audit and WHT spec, 12 Dec 2026, section 4.3; phase 27g). A WHT ledger row is
-- locked once, when its month is over and matches 2300 and 2305; its PRN and remittance are recorded once, after
-- the lock, and then nothing about it changes.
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
    RETURN NEW;
END;
$$;
-- +goose StatementEnd
