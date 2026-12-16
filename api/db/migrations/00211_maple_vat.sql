-- +goose Up
-- Maple registered for VAT (Edwin, 14 Dec 2026). 2330 holds the output VAT in Maple's prices (18/118 of each sale
-- of its own supply) until the monthly return is paid. The registration is URA's certificate, recorded by one admin
-- and verified by another before it starts; there is one, and once verified it never changes. A deferred payment
-- keeps the VAT it held, so its months earn only the rest and a refund of unearned months gives their VAT back.
INSERT INTO chart_of_accounts (code, name, account_type, currency, purpose, entity_kind) VALUES
    ('2330', 'VAT Output Payable', 'liability', 'UGX', 'Output VAT (18/118 of each VAT-inclusive sale of Maple''s own supply), paid to URA with the monthly return', NULL)
ON CONFLICT (code) DO NOTHING;

CREATE TABLE maple_vat_registration (
    only_one           boolean     PRIMARY KEY DEFAULT true CHECK (only_one),
    tin                text        NOT NULL CHECK (tin ~ '^[0-9]{10}$'),
    effective_from     date        NOT NULL,
    certificate_uri    text        NOT NULL CHECK (length(btrim(certificate_uri)) BETWEEN 1 AND 500),
    certificate_sha256 text        NOT NULL CHECK (certificate_sha256 ~ '^[0-9a-f]{64}$'),
    recorded_by        bigint      NOT NULL REFERENCES accounts_user(id),
    recorded_at        timestamptz NOT NULL DEFAULT now(),
    verified_by        bigint      REFERENCES accounts_user(id),
    verified_at        timestamptz,
    CHECK ((verified_by IS NULL) = (verified_at IS NULL)),
    CHECK (verified_by IS DISTINCT FROM recorded_by)
);

-- +goose StatementBegin
CREATE FUNCTION maple_vat_registration_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        IF current_setting('maple.ledger_purge', true) = 'on' OR OLD.verified_by IS NULL THEN
            RETURN OLD;
        END IF;
        RAISE EXCEPTION 'a verified VAT registration is never deleted' USING ERRCODE = '42501';
    END IF;
    IF OLD.verified_by IS NOT NULL THEN
        RAISE EXCEPTION 'a verified VAT registration never changes' USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
END;
$$;
-- +goose StatementEnd

CREATE TRIGGER maple_vat_registration_guard BEFORE UPDATE OR DELETE ON maple_vat_registration
    FOR EACH ROW EXECUTE FUNCTION maple_vat_registration_guard();

ALTER TABLE ledger_deferrals ADD COLUMN vat bigint NOT NULL DEFAULT 0;
ALTER TABLE ledger_deferrals ADD CONSTRAINT ledger_deferrals_vat CHECK (vat >= 0 AND vat < gross);

-- +goose Down
ALTER TABLE ledger_deferrals DROP CONSTRAINT ledger_deferrals_vat;
ALTER TABLE ledger_deferrals DROP COLUMN vat;
DROP TABLE maple_vat_registration;
DROP FUNCTION maple_vat_registration_guard();
DELETE FROM chart_of_accounts WHERE code = '2330' AND NOT EXISTS (SELECT 1 FROM journal_lines WHERE account_code = '2330');
