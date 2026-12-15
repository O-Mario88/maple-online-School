-- +goose Up
-- A refund takes two of Maple's admins (Edwin, 12 Dec 2026; phase 27f, maker-checker): one requests it and it
-- waits as "Awaiting 2nd"; another approves it, and only then does the provider send the money back, or turns it
-- down. Nobody decides a refund they requested, and a payment has one refund waiting at a time.
CREATE TABLE maple_refund_requests (
    id           bigint      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    payment_id   bigint      NOT NULL REFERENCES maple_payments(id) ON DELETE CASCADE,
    amount_ugx   bigint      NOT NULL CHECK (amount_ugx > 0),
    reason       text        NOT NULL CHECK (length(reason) BETWEEN 1 AND 200),
    requested_by bigint      NOT NULL REFERENCES accounts_user(id),
    requested_at timestamptz NOT NULL DEFAULT now(),
    status       text        NOT NULL DEFAULT 'Awaiting 2nd' CHECK (status IN ('Awaiting 2nd', 'Approved', 'Rejected')),
    decided_by   bigint      REFERENCES accounts_user(id),
    decided_at   timestamptz,
    CHECK ((status = 'Awaiting 2nd') = (decided_by IS NULL)),
    CHECK ((decided_by IS NULL) = (decided_at IS NULL)),
    CONSTRAINT maple_refund_requests_two_people CHECK (decided_by IS NULL OR decided_by <> requested_by)
);
CREATE UNIQUE INDEX maple_refund_requests_one_waiting ON maple_refund_requests (payment_id) WHERE status = 'Awaiting 2nd';

-- +goose Down
DROP TABLE maple_refund_requests;
