-- +goose Up
-- Equipment sold or scrapped (Edwin, 12 Dec 2026; the audit and tax spec, section 6.3). One admin proposes the
-- disposal with its date, proceeds (0 when scrapped) and reason; another approves it (maker-checker), which
-- depreciates the asset to its month of disposal and takes it off the books: Dr 1605 its depreciation, Dr 1000 the
-- proceeds, Cr 1600 its cost, the difference to 4910 (a gain is a credit). For tax the proceeds leave its class's
-- pool; the corporate tax bridge takes the book gain or loss out.
INSERT INTO chart_of_accounts (code, name, account_type, currency, purpose, entity_kind) VALUES
    ('4910', 'Gain / (Loss) on Disposal of Equipment', 'revenue', 'UGX', 'Proceeds from equipment sold or scrapped less its book value', NULL)
ON CONFLICT (code) DO NOTHING;

ALTER TABLE fixed_assets
    DROP CONSTRAINT fixed_assets_status_check,
    ADD CONSTRAINT fixed_assets_status_check CHECK (status IN ('Proposed', 'Active', 'Disposed', 'Rejected')),
    DROP CONSTRAINT fixed_assets_check3,
    ADD CONSTRAINT fixed_assets_capitalised CHECK ((status IN ('Active', 'Disposed')) = (entry_key IS NOT NULL)),
    DROP CONSTRAINT fixed_assets_check4,
    ADD CONSTRAINT fixed_assets_depreciated_once_capitalised CHECK (status IN ('Active', 'Disposed') OR depreciated_months = 0);

CREATE TABLE asset_disposals (
    id           bigint      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    asset_id     bigint      NOT NULL REFERENCES fixed_assets(id),
    disposed_on  date        NOT NULL,
    proceeds_ugx bigint      NOT NULL CHECK (proceeds_ugx >= 0),
    reason       text        NOT NULL CHECK (length(reason) BETWEEN 1 AND 300),
    status       text        NOT NULL DEFAULT 'Proposed' CHECK (status IN ('Proposed', 'Approved', 'Rejected')),
    proposed_by  bigint      NOT NULL REFERENCES accounts_user(id),
    proposed_at  timestamptz NOT NULL DEFAULT now(),
    decided_by   bigint      REFERENCES accounts_user(id),
    decided_at   timestamptz,
    note         text        NOT NULL DEFAULT '' CHECK (length(note) <= 300),
    entry_key    text        UNIQUE REFERENCES journal_entries(idempotency_key),
    CHECK ((status = 'Proposed') = (decided_by IS NULL)),
    CHECK ((decided_by IS NULL) = (decided_at IS NULL)),
    CHECK ((status = 'Approved') = (entry_key IS NOT NULL)),
    CONSTRAINT asset_disposals_two_people CHECK (decided_by IS NULL OR decided_by <> proposed_by)
);
-- An asset has at most one disposal waiting or done.
CREATE UNIQUE INDEX asset_disposals_one_open ON asset_disposals (asset_id) WHERE status IN ('Proposed', 'Approved');

-- +goose Down
DROP TABLE asset_disposals;
ALTER TABLE fixed_assets
    DROP CONSTRAINT fixed_assets_depreciated_once_capitalised,
    ADD CONSTRAINT fixed_assets_check4 CHECK (status = 'Active' OR depreciated_months = 0),
    DROP CONSTRAINT fixed_assets_capitalised,
    ADD CONSTRAINT fixed_assets_check3 CHECK ((status = 'Active') = (entry_key IS NOT NULL)),
    DROP CONSTRAINT fixed_assets_status_check,
    ADD CONSTRAINT fixed_assets_status_check CHECK (status IN ('Proposed', 'Active', 'Rejected'));
