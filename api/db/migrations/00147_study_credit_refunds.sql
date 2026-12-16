-- +goose Up
-- Unspent Study Credits go back to the rail that paid for them (docs/maple-wallet-ledger-spec.md, flow 7, Option A),
-- one row per top-up a refund draws on, posted to the ledger with the key 'studycredits:refund:<id>'. A top-up is
-- never refunded beyond what it brought in.
CREATE TABLE study_credit_refunds (
    id                 bigint      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    holder_id          bigint      NOT NULL REFERENCES accounts_user(id) ON DELETE RESTRICT,
    topup_id           bigint      NOT NULL REFERENCES study_credit_topups(id) ON DELETE RESTRICT,
    amount_ugx         bigint      NOT NULL CHECK (amount_ugx > 0),
    provider_reference text        NOT NULL UNIQUE,
    created_at         timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX study_credit_refunds_holder ON study_credit_refunds (holder_id, created_at);
CREATE INDEX study_credit_refunds_topup ON study_credit_refunds (topup_id);

-- +goose Down
DROP TABLE study_credit_refunds;
