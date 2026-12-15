-- +goose Up
-- Maple Command's Teacher Payout Approvals, Disbursals & Dispute Center. Teachers' payout requests wait for Maple's
-- admins: one approval is enough unless the payout is UGX 2,000,000 or more or high risk, which needs two different
-- admins. Approved payouts are scheduled for the next disbursement run; each run's transfers go through the payment
-- provider, and a failed transfer is retried, waiting longer each time, until a person takes it over. Disputes about
-- payouts move through review to resolution.

CREATE TABLE command_payout_requests (
    id           bigint      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    reference    text        NOT NULL UNIQUE CHECK (reference ~ '^PO-[0-9]{4,}$'),
    teacher_id   bigint      NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    school       text        NOT NULL DEFAULT '' CHECK (length(school) <= 120),
    amount_ugx   bigint      NOT NULL CHECK (amount_ugx > 0),
    method       text        NOT NULL CHECK (method IN ('MoMo', 'Mobile Money', 'Bank Transfer', 'Stripe')),
    destination  text        NOT NULL DEFAULT '' CHECK (length(destination) <= 80),
    risk         text        NOT NULL CHECK (risk IN ('Low', 'Med', 'High')),
    status       text        NOT NULL DEFAULT 'Pending'
                 CHECK (status IN ('Pending', 'Awaiting 2nd', 'Approved', 'Held', 'Rejected', 'Scheduled', 'Disbursed')),
    photo_key    text        NOT NULL DEFAULT '',
    submitted_at timestamptz NOT NULL DEFAULT now(),
    decided_at   timestamptz,
    decided_by   bigint      REFERENCES accounts_user(id) ON DELETE SET NULL
);

CREATE INDEX command_payout_requests_status_idx ON command_payout_requests (status, submitted_at DESC);

-- Each admin's approval of a payout; the same admin can't approve one twice.
CREATE TABLE command_payout_approvals (
    request_id bigint      NOT NULL REFERENCES command_payout_requests(id) ON DELETE CASCADE,
    by_user_id bigint      NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    by_name    text        NOT NULL CHECK (char_length(by_name) BETWEEN 1 AND 120),
    at         timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (request_id, by_user_id)
);

-- The money sent: a run's transfer waits (Processing) until its run, then is Completed, or Retrying after a failed
-- attempt, or in Manual Review once it has failed three times.
CREATE TABLE command_payout_transfers (
    id           bigint      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    txn          text        NOT NULL UNIQUE CHECK (txn ~ '^TXN-[0-9]{6,}$'),
    reference    text        NOT NULL UNIQUE CHECK (reference ~ '^PAY-[0-9]{8}-[0-9]{3,}$'),
    request_id   bigint      REFERENCES command_payout_requests(id) ON DELETE SET NULL,
    amount_ugx   bigint      NOT NULL CHECK (amount_ugx > 0),
    method       text        NOT NULL CHECK (method IN ('MoMo', 'Mobile Money', 'Bank Transfer', 'Stripe')),
    destination  text        NOT NULL DEFAULT '' CHECK (length(destination) <= 80),
    status       text        NOT NULL CHECK (status IN ('Processing', 'Completed', 'Retrying', 'Manual Review')),
    attempts     int         NOT NULL DEFAULT 0 CHECK (attempts >= 0),
    run_at       timestamptz NOT NULL,
    provider_ref text        NOT NULL DEFAULT '',
    completed_at timestamptz,
    created_by   bigint      REFERENCES accounts_user(id) ON DELETE SET NULL
);

CREATE INDEX command_payout_transfers_due_idx ON command_payout_transfers (status, run_at);

CREATE TABLE command_payout_disputes (
    id         bigint      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    reference  text        NOT NULL UNIQUE CHECK (reference ~ '^DS-[0-9]{8}-[0-9]{3,}$'),
    issue      text        NOT NULL CHECK (char_length(issue) BETWEEN 1 AND 120),
    status     text        NOT NULL DEFAULT 'Open' CHECK (status IN ('Open', 'Under Review', 'Investigating', 'Resolved')),
    opened_at  timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    updated_by bigint      REFERENCES accounts_user(id) ON DELETE SET NULL
);

-- +goose Down
DROP TABLE IF EXISTS command_payout_disputes;
DROP TABLE IF EXISTS command_payout_transfers;
DROP TABLE IF EXISTS command_payout_approvals;
DROP TABLE IF EXISTS command_payout_requests;
