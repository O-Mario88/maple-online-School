-- +goose Up
-- A corporate tax holiday (the audit and tax spec, section 3 Tier 2; Edwin, 13 Dec 2026): a fiscal year is taxed at
-- 0% only with URA's written confirmation on file, recorded by one admin and verified by another. The letter's
-- reference, where it is kept and its SHA-256 never change once recorded; verification is set once.
CREATE TABLE cit_tax_holidays (
    fiscal_year   text        PRIMARY KEY CHECK (fiscal_year ~ '^FY[0-9]{4}-[0-9]{2}$'),
    reference     text        NOT NULL CHECK (length(btrim(reference)) BETWEEN 3 AND 80),
    letter_uri    text        NOT NULL CHECK (length(btrim(letter_uri)) BETWEEN 1 AND 500),
    letter_sha256 text        NOT NULL CHECK (letter_sha256 ~ '^[0-9a-f]{64}$'),
    recorded_by   bigint      NOT NULL REFERENCES accounts_user(id),
    recorded_at   timestamptz NOT NULL DEFAULT now(),
    verified_by   bigint      REFERENCES accounts_user(id),
    verified_at   timestamptz,
    CHECK ((verified_by IS NULL) = (verified_at IS NULL)),
    CHECK (verified_by IS DISTINCT FROM recorded_by)
);

-- +goose StatementBegin
CREATE FUNCTION cit_tax_holiday_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        IF current_setting('maple.ledger_purge', true) = 'on' THEN
            RETURN OLD;
        END IF;
        RAISE EXCEPTION 'a tax holiday letter is never deleted' USING ERRCODE = '42501';
    END IF;
    IF (NEW.fiscal_year, NEW.reference, NEW.letter_uri, NEW.letter_sha256, NEW.recorded_by, NEW.recorded_at)
       IS DISTINCT FROM (OLD.fiscal_year, OLD.reference, OLD.letter_uri, OLD.letter_sha256, OLD.recorded_by, OLD.recorded_at)
       OR (OLD.verified_by IS NOT NULL AND (NEW.verified_by, NEW.verified_at) IS DISTINCT FROM (OLD.verified_by, OLD.verified_at)) THEN
        RAISE EXCEPTION 'a tax holiday letter changes only to be verified, once' USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
END;
$$;
-- +goose StatementEnd

CREATE TRIGGER cit_tax_holidays_guard BEFORE UPDATE OR DELETE ON cit_tax_holidays
    FOR EACH ROW EXECUTE FUNCTION cit_tax_holiday_guard();

-- +goose Down
DROP TABLE cit_tax_holidays;
DROP FUNCTION cit_tax_holiday_guard();
