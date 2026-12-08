-- +goose Up
-- Allow recording teacher earnings (classes, 1-on-1 tutoring, bootcamps) in the Maple wallet ledger.
ALTER TABLE wallet_entries DROP CONSTRAINT IF EXISTS wallet_entries_kind_check;
ALTER TABLE wallet_entries
    ADD CONSTRAINT wallet_entries_kind_check
    CHECK (kind IN ('topup', 'booking', 'refund', 'adjustment', 'earning'));

-- +goose Down
ALTER TABLE wallet_entries DROP CONSTRAINT IF EXISTS wallet_entries_kind_check;
ALTER TABLE wallet_entries
    ADD CONSTRAINT wallet_entries_kind_check
    CHECK (kind IN ('topup', 'booking', 'refund', 'adjustment'));
