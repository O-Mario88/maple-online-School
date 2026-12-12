-- +goose Up
-- Each teacher's tax profile (Edwin's audit and WHT spec, 12 Dec 2026, sections 1 and 7; phase 27d). The database
-- holds each classification to its rate and evidence: residents (individuals and companies) 6% with a 10-digit TIN;
-- non-residents 15%, or a treaty rate with its country; URA-exempt 0% with the exemption certificate and its expiry.
-- A profile is verified by someone other than the teacher; changing it clears the verification. No payout goes to
-- a teacher without a verified, unexpired profile (ledger.AuthorizeDisbursement).
CREATE TABLE teacher_tax_profiles (
    teacher_id            bigint      PRIMARY KEY REFERENCES accounts_user(id) ON DELETE CASCADE,
    classification        text        NOT NULL CHECK (classification IN ('RESIDENT_INDIVIDUAL', 'RESIDENT_COMPANY', 'NON_RESIDENT', 'URA_WHT_EXEMPT')),
    tin                   text        CHECK (tin ~ '^[0-9]{10}$'),
    vat_registered        boolean     NOT NULL DEFAULT false,
    wht_rate_bp           integer     NOT NULL CHECK (wht_rate_bp BETWEEN 0 AND 1500),
    treaty_country        text        CHECK (treaty_country ~ '^[A-Z]{2}$'),
    exemption_uri         text        CHECK (length(exemption_uri) BETWEEN 1 AND 500),
    exemption_expires_on  date,
    submitted_at          timestamptz NOT NULL DEFAULT now(),
    verified_by           bigint      REFERENCES accounts_user(id),
    verified_at           timestamptz,
    CHECK ((verified_by IS NULL) = (verified_at IS NULL)),
    CHECK (verified_by IS NULL OR verified_by <> teacher_id),
    -- A resident or exempt teacher has a TIN; only an agency (a resident company) registers for VAT.
    CHECK (classification = 'NON_RESIDENT' OR tin IS NOT NULL),
    CHECK (NOT vat_registered OR classification = 'RESIDENT_COMPANY'),
    CHECK (CASE classification
        WHEN 'NON_RESIDENT' THEN (treaty_country IS NULL AND wht_rate_bp = 1500) OR (treaty_country IS NOT NULL AND wht_rate_bp < 1500)
        WHEN 'URA_WHT_EXEMPT' THEN wht_rate_bp = 0 AND treaty_country IS NULL
        ELSE wht_rate_bp = 600 AND treaty_country IS NULL END),
    CHECK ((classification = 'URA_WHT_EXEMPT') = (exemption_uri IS NOT NULL AND exemption_expires_on IS NOT NULL)
        AND (classification = 'URA_WHT_EXEMPT' OR (exemption_uri IS NULL AND exemption_expires_on IS NULL)))
);
CREATE INDEX teacher_tax_profiles_unverified ON teacher_tax_profiles (submitted_at) WHERE verified_at IS NULL;

-- +goose Down
DROP TABLE teacher_tax_profiles;
