-- +goose Up
-- Extend wallet_entries kind check to allow teacher payout withdrawals.
ALTER TABLE wallet_entries DROP CONSTRAINT IF EXISTS wallet_entries_kind_check;
ALTER TABLE wallet_entries
    ADD CONSTRAINT wallet_entries_kind_check
    CHECK (kind IN ('topup', 'booking', 'refund', 'adjustment', 'earning', 'payout'));

-- Structured teacher earnings ledger (BYOS classes, Marketplace classes, Resource sales, Escrow).
CREATE TABLE IF NOT EXISTS teacher_earning_records (
    id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    teacher_id    bigint      NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    source_type   text        NOT NULL CHECK (source_type IN ('byos_class', 'marketplace_class', 'resource_sale')),
    description   text        NOT NULL,
    student_count int         NOT NULL DEFAULT 0,
    amount_minor  bigint      NOT NULL CHECK (amount_minor > 0),
    currency      char(3)     NOT NULL DEFAULT 'UGX',
    status        text        NOT NULL DEFAULT 'completed' CHECK (status IN ('completed', 'in_escrow')),
    earned_at     timestamptz NOT NULL DEFAULT now(),
    created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS teacher_earning_records_teacher_idx
    ON teacher_earning_records (teacher_id, earned_at DESC);

-- Saved teacher payout destinations (MTN MoMo, Airtel Money, M-Pesa, Bank).
CREATE TABLE IF NOT EXISTS teacher_payout_methods (
    id             bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    teacher_id     bigint      NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    provider       text        NOT NULL CHECK (provider IN ('mtn', 'airtel', 'mpesa', 'bank')),
    label          text        NOT NULL,
    account_detail text        NOT NULL,
    is_primary     boolean     NOT NULL DEFAULT false,
    created_at     timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS teacher_payout_methods_teacher_idx
    ON teacher_payout_methods (teacher_id, is_primary DESC, id ASC);

-- Instant withdrawal / payout history.
CREATE TABLE IF NOT EXISTS teacher_payout_requests (
    id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    teacher_id   bigint      NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    method_id    bigint      REFERENCES teacher_payout_methods(id) ON DELETE SET NULL,
    provider     text        NOT NULL CHECK (provider IN ('mtn', 'airtel', 'mpesa', 'bank')),
    destination  text        NOT NULL,
    amount_minor bigint      NOT NULL CHECK (amount_minor > 0),
    currency     char(3)     NOT NULL DEFAULT 'UGX',
    status       text        NOT NULL DEFAULT 'completed' CHECK (status IN ('completed', 'processing')),
    reference    text        NOT NULL,
    created_at   timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS teacher_payout_requests_teacher_idx
    ON teacher_payout_requests (teacher_id, created_at DESC);

-- +goose Down
DROP TABLE IF EXISTS teacher_payout_requests;
DROP TABLE IF EXISTS teacher_payout_methods;
DROP TABLE IF EXISTS teacher_earning_records;
ALTER TABLE wallet_entries DROP CONSTRAINT IF EXISTS wallet_entries_kind_check;
ALTER TABLE wallet_entries
    ADD CONSTRAINT wallet_entries_kind_check
    CHECK (kind IN ('topup', 'booking', 'refund', 'adjustment', 'earning'));
