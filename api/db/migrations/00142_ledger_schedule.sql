-- +goose Up
-- Phase 23c of Maple's ledger: what money posts from events needs. Tutoring paid at booking waits in escrow until
-- the session is delivered (Flow D posts the split only on delivery); the rates the posting rules use are dated rows,
-- so a change applies from its date; and prepaid subscriptions keep a schedule the monthly recognition run earns.

INSERT INTO chart_of_accounts (code, name, account_type, currency, purpose) VALUES
    ('2130', 'Tutoring Escrow', 'liability', 'UGX', 'Tutoring and marking paid at booking, held until delivered or refunded');

-- The rates in force from a date, in basis points (1/100 of a percent).
CREATE TABLE ledger_policy (
    effective_from        date   PRIMARY KEY,
    momo_fee_bp           bigint NOT NULL CHECK (momo_fee_bp BETWEEN 0 AND 10000),
    card_fee_bp           bigint NOT NULL CHECK (card_fee_bp BETWEEN 0 AND 10000),
    app_store_sbp_bp      bigint NOT NULL CHECK (app_store_sbp_bp BETWEEN 0 AND 10000),
    app_store_standard_bp bigint NOT NULL CHECK (app_store_standard_bp BETWEEN 0 AND 10000),
    async_pool_bp         bigint NOT NULL CHECK (async_pool_bp BETWEEN 0 AND 10000),
    live_pool_bp          bigint NOT NULL CHECK (live_pool_bp BETWEEN 0 AND 10000),
    tutor_share_bp        bigint NOT NULL CHECK (tutor_share_bp BETWEEN 0 AND 10000),
    CHECK (async_pool_bp + live_pool_bp <= 10000)
);
-- Edwin's ledger spec of 10 Dec 2026.
INSERT INTO ledger_policy VALUES ('2026-01-01', 300, 480, 1500, 3000, 2500, 1500, 7500);

-- A payment earned over several months: the monthly run recognizes one month at a time until all are earned, or
-- a refund takes back what is still unearned.
CREATE TABLE ledger_deferrals (
    id              bigint      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    -- The receipt entry's idempotency key; each month's entry is keyed from it.
    idempotency_key text        NOT NULL UNIQUE,
    revenue_stream  text        NOT NULL CHECK (revenue_stream IN ('B2C_MARKETPLACE', 'B2B_INSTITUTIONAL')),
    clearing        text        NOT NULL REFERENCES chart_of_accounts(code),
    gross           bigint      NOT NULL CHECK (gross > 0),
    fee             bigint      NOT NULL CHECK (fee >= 0 AND fee < gross),
    months          int         NOT NULL CHECK (months BETWEEN 1 AND 36),
    first_month     date        NOT NULL CHECK (extract(day FROM first_month) = 1),
    recognized      int         NOT NULL DEFAULT 0,
    refunded_on     date,
    source_type     text        NOT NULL DEFAULT '',
    source_id       text        NOT NULL DEFAULT '',
    created_at      timestamptz NOT NULL DEFAULT now(),
    CHECK (recognized BETWEEN 0 AND months)
);
CREATE INDEX ledger_deferrals_open ON ledger_deferrals (first_month) WHERE refunded_on IS NULL;

-- +goose Down
DROP TABLE ledger_deferrals;
DROP TABLE ledger_policy;
DELETE FROM chart_of_accounts WHERE code = '2130';
