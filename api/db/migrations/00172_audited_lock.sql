-- +goose Up
-- The audited lock (the audit and tax spec, Tier 3; phase 27k). Once the external auditor has signed, one admin
-- uploads the signed report, which is kept in the write-once archive, and proposes the lock; another admin confirms
-- it, which builds the year's ISA 230 pack, keeps it in the archive for five years and locks the year: nothing more
-- is dated in it and the row never changes again.
ALTER TABLE fiscal_years DROP CONSTRAINT fiscal_years_status_check;
ALTER TABLE fiscal_years
    ADD CONSTRAINT fiscal_years_status_check CHECK (status IN ('OPEN', 'LOCK_PROPOSED', 'AUDITED_LOCKED')),
    ADD COLUMN lock_proposed_by bigint REFERENCES accounts_user(id),
    ADD COLUMN lock_proposed_at timestamptz,
    ADD COLUMN report_uri  text NOT NULL DEFAULT '',
    ADD COLUMN pack_uri    text NOT NULL DEFAULT '',
    ADD COLUMN pack_sha256 text NOT NULL DEFAULT '' CHECK (pack_sha256 = '' OR pack_sha256 ~ '^[0-9a-f]{64}$'),
    ADD COLUMN retain_until date,
    ADD CONSTRAINT fiscal_years_proposed CHECK (status = 'OPEN' OR (lock_proposed_by IS NOT NULL AND report_sha256 <> '' AND report_uri <> '')),
    ADD CONSTRAINT fiscal_years_locked CHECK ((status = 'AUDITED_LOCKED') = (locked_by IS NOT NULL AND locked_at IS NOT NULL
        AND pack_sha256 <> '' AND pack_uri <> '' AND retain_until IS NOT NULL)),
    ADD CONSTRAINT fiscal_years_two_people CHECK (locked_by IS NULL OR locked_by <> lock_proposed_by);

-- +goose StatementBegin
CREATE FUNCTION fiscal_year_sealed() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF OLD.status <> 'AUDITED_LOCKED' THEN
        RETURN COALESCE(NEW, OLD);
    END IF;
    IF TG_OP = 'DELETE' AND current_setting('maple.ledger_purge', true) = 'on' THEN
        RETURN OLD;
    END IF;
    RAISE EXCEPTION 'fiscal year % is audited and locked', OLD.fiscal_year USING ERRCODE = '42501';
END;
$$;
-- +goose StatementEnd
CREATE TRIGGER fiscal_years_sealed BEFORE UPDATE OR DELETE ON fiscal_years FOR EACH ROW EXECUTE FUNCTION fiscal_year_sealed();

-- +goose Down
DROP TRIGGER fiscal_years_sealed ON fiscal_years;
DROP FUNCTION fiscal_year_sealed();
ALTER TABLE fiscal_years
    DROP CONSTRAINT fiscal_years_two_people,
    DROP CONSTRAINT fiscal_years_locked,
    DROP CONSTRAINT fiscal_years_proposed,
    DROP COLUMN retain_until,
    DROP COLUMN pack_sha256,
    DROP COLUMN pack_uri,
    DROP COLUMN report_uri,
    DROP COLUMN lock_proposed_at,
    DROP COLUMN lock_proposed_by,
    DROP CONSTRAINT fiscal_years_status_check;
ALTER TABLE fiscal_years ADD CONSTRAINT fiscal_years_status_check CHECK (status IN ('OPEN', 'AUDITED_LOCKED'));
