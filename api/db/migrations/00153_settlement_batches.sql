-- +goose Up
-- Phase 23g: Settlement Reconciliation. Each day's money waiting in a clearing account (1010 Mobile Money, 1020
-- card), for the operating bank or the segregated wallet bank, is one settlement batch: the ledger entries behind
-- it say its gross, the gateway fees, the refunds and what the provider should deposit. Maple's admins match the
-- bank deposit to it and explain any difference; both post to the ledger. A deposit above what was expected is held
-- in 2190 Unidentified Receipts until someone explains it, as the approved page's reconciliation rules say.
INSERT INTO chart_of_accounts (code, name, account_type, currency, purpose, entity_kind) VALUES
    ('2190', 'Unidentified Receipts', 'liability', 'UGX', 'Bank deposits above what a provider settlement was expected to pay, held for review', NULL)
ON CONFLICT (code) DO NOTHING;

CREATE TABLE maple_settlement_batches (
    id           bigserial   PRIMARY KEY,
    reference    text        NOT NULL UNIQUE,
    clearing     text        NOT NULL CHECK (clearing IN ('1010', '1020')),
    wallet       boolean     NOT NULL,
    day          date        NOT NULL,
    transactions integer     NOT NULL CHECK (transactions >= 0),
    gross_ugx    bigint      NOT NULL,
    fees_ugx     bigint      NOT NULL,
    refunds_ugx  bigint      NOT NULL,
    deposit_ugx  bigint      CHECK (deposit_ugx IS NULL OR deposit_ugx >= 0),
    matched_at   timestamptz,
    resolved     boolean     NOT NULL DEFAULT false,
    note         text        NOT NULL DEFAULT '' CHECK (length(note) <= 300),
    escalated_at timestamptz,
    created_at   timestamptz NOT NULL DEFAULT now(),
    created_by   bigint      REFERENCES accounts_user(id) ON DELETE SET NULL
);
CREATE INDEX maple_settlement_batches_day ON maple_settlement_batches (day DESC);

-- The ledger entries each batch settles; an entry is in one batch at most.
CREATE TABLE maple_settlement_batch_entries (
    batch_id bigint NOT NULL REFERENCES maple_settlement_batches(id) ON DELETE CASCADE,
    entry_id bigint NOT NULL UNIQUE REFERENCES journal_entries(id) ON DELETE CASCADE,
    PRIMARY KEY (batch_id, entry_id)
);

-- +goose Down
DROP TABLE maple_settlement_batch_entries;
DROP TABLE maple_settlement_batches;
DELETE FROM chart_of_accounts WHERE code = '2190';
