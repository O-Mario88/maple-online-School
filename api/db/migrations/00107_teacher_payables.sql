-- +goose Up
-- Maple Command's Teacher Payables & Liability Register. What a teacher earned is their completed earning records
-- (teacher_earning_records) plus any adjustment; what they were paid is their payouts (teacher_payout_requests).
-- What Maple still owes them is kept apart from what they may withdraw now: a rolling reserve, earnings under
-- dispute and a hold for a missing requirement (such as a tax ID) stay owed until they are released.

-- One row per teacher Maple Command has managed: their register reference, subject and picture, and what is held back.
CREATE TABLE teacher_payable_accounts (
    teacher_id     bigint      PRIMARY KEY REFERENCES accounts_user(id) ON DELETE CASCADE,
    -- seq is the order teachers came onto the register, which is the order it lists them.
    seq            bigint      GENERATED ALWAYS AS IDENTITY UNIQUE,
    code           text        NOT NULL CHECK (code ~ '^TCH-[0-9]{6}$'),
    subject        text        NOT NULL DEFAULT '' CHECK (length(subject) <= 60),
    photo_key      text        NOT NULL DEFAULT '',
    reserve_ugx    bigint      NOT NULL DEFAULT 0 CHECK (reserve_ugx >= 0),
    dispute_ugx    bigint      NOT NULL DEFAULT 0 CHECK (dispute_ugx >= 0),
    dispute_reason text        NOT NULL DEFAULT '' CHECK (length(dispute_reason) <= 200),
    hold           text        NOT NULL DEFAULT '' CHECK (length(hold) <= 120),
    created_at     timestamptz NOT NULL DEFAULT now()
);

-- The register's journal: every earning, adjustment, payout, reserve, dispute and hold Maple Command records, with
-- the accounts it posts to. earned_ugx is how much the entry changes what the teacher earned (adjustments and
-- reversed disputes); amount_ugx is the entry's size.
CREATE TABLE teacher_payable_entries (
    id             bigint      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    teacher_id     bigint      NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    kind           text        NOT NULL CHECK (kind IN ('earning', 'adjustment', 'payout', 'reserve', 'reserve_release',
                                                       'dispute', 'dispute_upheld', 'dispute_reversed', 'hold_cleared')),
    amount_ugx     bigint      NOT NULL CHECK (amount_ugx >= 0),
    earned_ugx     bigint      NOT NULL DEFAULT 0,
    debit_account  text        NOT NULL DEFAULT '',
    credit_account text        NOT NULL DEFAULT '',
    reason         text        NOT NULL DEFAULT '' CHECK (length(reason) <= 200),
    by_user        bigint      REFERENCES accounts_user(id) ON DELETE SET NULL,
    at             timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX teacher_payable_entries_teacher_idx ON teacher_payable_entries (teacher_id, at DESC);

-- Payout batches: planned ones (Draft, Scheduled) and the ones Maple has paid.
CREATE TABLE teacher_payout_batches (
    id              bigint      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    reference       text        NOT NULL UNIQUE CHECK (reference ~ '^PB-[0-9]{4}-[0-9]{3,}$'),
    scheduled_on    date        NOT NULL,
    status          text        NOT NULL DEFAULT 'Draft' CHECK (status IN ('Draft', 'Scheduled', 'Paid')),
    teachers        int         NOT NULL DEFAULT 0 CHECK (teachers >= 0),
    amount_ugx      bigint      NOT NULL DEFAULT 0 CHECK (amount_ugx >= 0),
    paid_teachers   int         NOT NULL DEFAULT 0 CHECK (paid_teachers >= 0),
    paid_ugx        bigint      NOT NULL DEFAULT 0 CHECK (paid_ugx >= 0),
    channel         text        NOT NULL DEFAULT '',
    approved_by     bigint      REFERENCES accounts_user(id) ON DELETE SET NULL,
    second_approver text        NOT NULL DEFAULT '',
    paid_at         timestamptz
);

-- A payout Maple Command sent: who sent it and, for a batch, which.
ALTER TABLE teacher_payout_requests
    ADD COLUMN batch_id bigint REFERENCES teacher_payout_batches(id) ON DELETE SET NULL,
    ADD COLUMN paid_by  bigint REFERENCES accounts_user(id) ON DELETE SET NULL;

-- +goose Down
ALTER TABLE teacher_payout_requests DROP COLUMN IF EXISTS paid_by, DROP COLUMN IF EXISTS batch_id;
DROP TABLE IF EXISTS teacher_payout_batches;
DROP TABLE IF EXISTS teacher_payable_entries;
DROP TABLE IF EXISTS teacher_payable_accounts;
