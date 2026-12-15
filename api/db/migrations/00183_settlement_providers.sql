-- +goose Up
-- Settlements by provider (the Settlements page, Dec 2026). MTN MoMo and Airtel Money share the mobile money
-- clearing account (1010) but each deposits its own money, so a day's money is batched by provider: the provider
-- named in the receipts' metadata, or the rail's name for money posted before providers were recorded. New batches
-- are numbered ST-1001, ST-1002 ... Each step an admin takes on a batch keeps its time, so the page can show its
-- history, and an escalation keeps what was asked of the provider.
ALTER TABLE maple_settlement_batches
    ADD COLUMN provider        text        NOT NULL DEFAULT '' CHECK (length(provider) <= 40),
    ADD COLUMN resolved_at     timestamptz,
    ADD COLUMN escalation_note text        NOT NULL DEFAULT '' CHECK (length(escalation_note) <= 300);

UPDATE maple_settlement_batches SET provider = CASE clearing WHEN '1010' THEN 'Mobile Money' ELSE 'Card' END;
UPDATE maple_settlement_batches SET resolved_at = COALESCE(matched_at, created_at) WHERE resolved;

CREATE SEQUENCE maple_settlement_batch_number START 1001;

-- +goose Down
DROP SEQUENCE maple_settlement_batch_number;
ALTER TABLE maple_settlement_batches DROP COLUMN escalation_note, DROP COLUMN resolved_at, DROP COLUMN provider;
