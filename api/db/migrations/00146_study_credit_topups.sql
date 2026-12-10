-- +goose Up
-- Study Credits are bought by mobile money or card (docs/maple-wallet-ledger-spec.md, flow 1; phase 23h). Each
-- purchase waits here until the provider's signed confirmation arrives; only then does the wallet, and the ledger,
-- receive it, through internal/ledger.TopUpWallet with the key 'studycredits:topup:<id>'.
CREATE TABLE study_credit_topups (
    id                 bigint      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    holder_id          bigint      NOT NULL REFERENCES accounts_user(id) ON DELETE RESTRICT,
    method             text        NOT NULL CHECK (method IN ('mtn_momo', 'airtel_money', 'card')),
    phone              text        NOT NULL DEFAULT '' CHECK (length(phone) <= 20),
    provider           text        NOT NULL DEFAULT '',
    provider_reference text        UNIQUE,
    amount_ugx         bigint      NOT NULL CHECK (amount_ugx > 0 AND amount_ugx <= 500000),
    status             text        NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'succeeded', 'failed')),
    failure_reason     text        NOT NULL DEFAULT '' CHECK (length(failure_reason) <= 200),
    created_at         timestamptz NOT NULL DEFAULT now(),
    settled_at         timestamptz
);
CREATE INDEX study_credit_topups_holder ON study_credit_topups (holder_id, created_at DESC);

-- +goose Down
DROP TABLE study_credit_topups;
