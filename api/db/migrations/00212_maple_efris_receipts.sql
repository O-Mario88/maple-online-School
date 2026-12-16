-- +goose Up
-- The Tax & Compliance page (Edwin's mockup; VAT registration decided 14 Dec 2026). Each sale that holds output VAT
-- gets a fiscal receipt from URA's eFRIS: its reference and invoice number are Maple's, its FDN is URA's, and until
-- eFRIS accepts it it is Pending or Failed and can be sent again. The exemptions are the VAT treatments the page
-- lists, and the audit trail is what Maple's admins did on the page.
CREATE SEQUENCE maple_efris_number;

CREATE TABLE maple_efris_receipts (
    entry_key    text        PRIMARY KEY CHECK (length(entry_key) BETWEEN 1 AND 200),
    reference    text        NOT NULL UNIQUE CHECK (reference ~ '^TXN-[0-9]{8}-[0-9]{3,}$'),
    invoice      text        NOT NULL UNIQUE CHECK (invoice ~ '^INV-[0-9]{8}-[0-9]{3,}$'),
    status       text        NOT NULL DEFAULT 'Pending' CHECK (status IN ('Pending', 'Submitted', 'Failed')),
    fdn          text        CHECK (length(fdn) BETWEEN 1 AND 60),
    attempts     int         NOT NULL DEFAULT 0 CHECK (attempts >= 0),
    last_error   text        NOT NULL DEFAULT '' CHECK (length(last_error) <= 200),
    submitted_at timestamptz,
    created_at   timestamptz NOT NULL DEFAULT now(),
    CHECK ((status = 'Submitted') = (fdn IS NOT NULL AND submitted_at IS NOT NULL))
);

CREATE TABLE maple_tax_exemptions (
    item     text PRIMARY KEY CHECK (length(item) BETWEEN 1 AND 120),
    rule     text NOT NULL CHECK (length(rule) BETWEEN 1 AND 120),
    position int  NOT NULL DEFAULT 0
);

CREATE TABLE maple_tax_audit (
    id      bigint      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    at      timestamptz NOT NULL DEFAULT now(),
    user_id bigint      REFERENCES accounts_user(id),
    line    text        NOT NULL CHECK (length(line) BETWEEN 1 AND 300)
);
CREATE INDEX maple_tax_audit_at ON maple_tax_audit (at DESC);

-- +goose Down
DROP TABLE maple_tax_audit;
DROP TABLE maple_tax_exemptions;
DROP TABLE maple_efris_receipts;
DROP SEQUENCE maple_efris_number;
