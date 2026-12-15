-- +goose Up
-- Learner Billing & Subscriptions (/learn/billing): extends access_subscriptions with billing cycle,
-- auto-renew and scheduled downgrade fields, and stores each learner's saved payment methods,
-- tutoring credit wallet preferences and verified purchase receipts.

ALTER TABLE access_subscriptions
    ADD COLUMN IF NOT EXISTS billing_cycle   text    NOT NULL DEFAULT 'monthly' CHECK (billing_cycle IN ('monthly', 'term', 'annual')),
    ADD COLUMN IF NOT EXISTS auto_renew      boolean NOT NULL DEFAULT true,
    ADD COLUMN IF NOT EXISTS pending_plan_id text    REFERENCES access_plans(id),
    ADD COLUMN IF NOT EXISTS pending_cycle   text    CHECK (pending_cycle IS NULL OR pending_cycle IN ('monthly', 'term', 'annual'));

CREATE TABLE learner_billing_profiles (
    user_id                 bigint      PRIMARY KEY REFERENCES accounts_user(id) ON DELETE CASCADE,
    credit_balance          int         NOT NULL DEFAULT 0 CHECK (credit_balance >= 0),
    credits_used_this_month int         NOT NULL DEFAULT 0 CHECK (credits_used_this_month >= 0),
    auto_topup_on           boolean     NOT NULL DEFAULT false,
    auto_topup_below        int         NOT NULL DEFAULT 3 CHECK (auto_topup_below >= 0),
    auto_topup_add          int         NOT NULL DEFAULT 10 CHECK (auto_topup_add > 0),
    referral_code           text        NOT NULL DEFAULT '' CHECK (length(referral_code) <= 40),
    referral_reward_ugx     bigint      NOT NULL DEFAULT 10000 CHECK (referral_reward_ugx >= 0),
    updated_at              timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE learner_payment_methods (
    id         bigserial   PRIMARY KEY,
    user_id    bigint      NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    public_id  text        NOT NULL CHECK (length(public_id) BETWEEN 1 AND 64),
    kind       text        NOT NULL CHECK (kind IN ('card', 'mtn', 'airtel')),
    label      text        NOT NULL CHECK (length(label) BETWEEN 1 AND 80),
    sub        text        NOT NULL CHECK (length(sub) BETWEEN 1 AND 80),
    is_primary boolean     NOT NULL DEFAULT false,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (user_id, public_id),
    UNIQUE (user_id, sub)
);
CREATE INDEX learner_payment_methods_user ON learner_payment_methods (user_id, is_primary DESC, id ASC);

CREATE TABLE learner_billing_purchases (
    id              bigserial   PRIMARY KEY,
    receipt_id      text        NOT NULL UNIQUE CHECK (length(receipt_id) BETWEEN 1 AND 40),
    user_id         bigint      NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    title           text        NOT NULL CHECK (length(title) BETWEEN 1 AND 160),
    category        text        NOT NULL CHECK (category IN ('pass', 'credits', 'bootcamp')),
    amount_ugx      bigint      NOT NULL CHECK (amount_ugx > 0),
    method_label    text        NOT NULL CHECK (length(method_label) BETWEEN 1 AND 80),
    icon_key        text        NOT NULL DEFAULT 'buy-pass' CHECK (length(icon_key) BETWEEN 1 AND 40),
    purchased_at    timestamptz NOT NULL DEFAULT now(),
    idempotency_key text,
    UNIQUE (user_id, idempotency_key)
);
CREATE INDEX learner_billing_purchases_user ON learner_billing_purchases (user_id, purchased_at DESC, id DESC);

-- +goose Down
DROP TABLE IF EXISTS learner_billing_purchases;
DROP TABLE IF EXISTS learner_payment_methods;
DROP TABLE IF EXISTS learner_billing_profiles;

ALTER TABLE access_subscriptions
    DROP COLUMN IF EXISTS pending_cycle,
    DROP COLUMN IF EXISTS pending_plan_id,
    DROP COLUMN IF EXISTS auto_renew,
    DROP COLUMN IF EXISTS billing_cycle;
