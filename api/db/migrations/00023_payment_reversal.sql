-- +goose Up
-- Allow settled payments to be reversed with a balancing journal entry (audit PV-002).
ALTER TABLE fin_journals DROP CONSTRAINT IF EXISTS fin_journals_kind_check;
ALTER TABLE fin_journals ADD CONSTRAINT fin_journals_kind_check
    CHECK (kind IN ('invoice', 'payment', 'void', 'adjustment', 'reversal'));

ALTER TABLE fin_payments DROP CONSTRAINT IF EXISTS fin_payments_status_check;
ALTER TABLE fin_payments ADD CONSTRAINT fin_payments_status_check
    CHECK (status IN ('pending', 'successful', 'failed', 'reversed'));

ALTER TABLE fin_payments
    ADD COLUMN reversal_reason text NOT NULL DEFAULT '',
    ADD COLUMN reversed_at timestamptz,
    ADD COLUMN reversal_journal_id bigint REFERENCES fin_journals(id);

-- +goose Down
ALTER TABLE fin_payments
    DROP COLUMN reversal_journal_id,
    DROP COLUMN reversed_at,
    DROP COLUMN reversal_reason;

ALTER TABLE fin_payments DROP CONSTRAINT IF EXISTS fin_payments_status_check;
ALTER TABLE fin_payments ADD CONSTRAINT fin_payments_status_check
    CHECK (status IN ('pending', 'successful', 'failed'));

ALTER TABLE fin_journals DROP CONSTRAINT IF EXISTS fin_journals_kind_check;
ALTER TABLE fin_journals ADD CONSTRAINT fin_journals_kind_check
    CHECK (kind IN ('invoice', 'payment', 'void', 'adjustment'));
