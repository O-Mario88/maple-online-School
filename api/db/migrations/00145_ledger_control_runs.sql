-- +goose Up
-- The daily treasury controls' results (docs/maple-wallet-ledger-spec.md, section 4; phase 23i): one row per
-- control per day, rewritten if the day is checked again. A failed control other than refund_abuse on the latest
-- day freezes automated teacher payouts.
CREATE TABLE ledger_control_runs (
    day        date        NOT NULL,
    control    text        NOT NULL CHECK (control IN ('sweep', 'trust', 'clearing', 'margin', 'b2b_leakage', 'refund_abuse')),
    passed     boolean     NOT NULL,
    variance   bigint      NOT NULL DEFAULT 0,
    detail     text        NOT NULL DEFAULT '',
    checked_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (day, control)
);

-- +goose Down
DROP TABLE ledger_control_runs;
