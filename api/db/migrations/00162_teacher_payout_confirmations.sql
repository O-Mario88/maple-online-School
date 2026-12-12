-- +goose Up
-- A teacher payout batch above the dual-approval limit waits for the second approver it names (Edwin, 12 Dec 2026;
-- phase 27f, maker-checker): the admin who asks for it pays nobody, and only the named second approver can confirm
-- it, which pays it, or turn it down. The two are never the same person, and a scheduled batch waits once at a time.
CREATE TABLE teacher_payout_confirmations (
    id                 bigint      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    batch_id           bigint      REFERENCES teacher_payout_batches(id) ON DELETE CASCADE,
    teachers           bigint[]    NOT NULL,
    channel            text        NOT NULL CHECK (channel IN ('Mobile Money', 'Bank Transfer')),
    total_ugx          bigint      NOT NULL CHECK (total_ugx > 0),
    requested_by       bigint      NOT NULL REFERENCES accounts_user(id),
    requested_at       timestamptz NOT NULL DEFAULT now(),
    second_approver    text        NOT NULL,
    second_approver_id bigint      NOT NULL REFERENCES accounts_user(id),
    status             text        NOT NULL DEFAULT 'Awaiting 2nd' CHECK (status IN ('Awaiting 2nd', 'Paid', 'Rejected')),
    decided_at         timestamptz,
    CHECK ((status = 'Awaiting 2nd') = (decided_at IS NULL)),
    CONSTRAINT teacher_payout_confirmations_two_people CHECK (second_approver_id <> requested_by)
);
CREATE UNIQUE INDEX teacher_payout_confirmations_one_waiting ON teacher_payout_confirmations (batch_id) WHERE status = 'Awaiting 2nd';
CREATE INDEX teacher_payout_confirmations_waiting ON teacher_payout_confirmations (second_approver_id) WHERE status = 'Awaiting 2nd';

-- +goose Down
DROP TABLE teacher_payout_confirmations;
