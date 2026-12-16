-- +goose Up
-- A learner buys or changes their own study pass on the Billing page (mobile/src/features/learner/billing). A pass
-- paid through a provider waits here until the provider confirms it; a cheaper pass waits on the subscription for
-- the renewal date.
CREATE TABLE access_pass_orders (
    id                 bigint      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    learner_id         bigint      NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    plan_id            text        NOT NULL REFERENCES access_plans(id),
    billing            text        NOT NULL CHECK (billing IN ('Monthly', 'Termly', 'Annual')),
    amount_ugx         bigint      NOT NULL CHECK (amount_ugx > 0),
    method             text        NOT NULL CHECK (method IN ('mtn_momo', 'airtel_money', 'card')),
    phone              text        NOT NULL DEFAULT '',
    provider           text,
    provider_reference text,
    status             text        NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'failed')),
    reason             text        NOT NULL DEFAULT '' CHECK (length(reason) <= 300),
    created_at         timestamptz NOT NULL DEFAULT now(),
    settled_at         timestamptz
);
CREATE UNIQUE INDEX access_pass_orders_reference ON access_pass_orders (provider, provider_reference) WHERE provider_reference IS NOT NULL;
CREATE INDEX access_pass_orders_learner ON access_pass_orders (learner_id, created_at DESC);

ALTER TABLE access_subscriptions
    ADD COLUMN next_plan_id text REFERENCES access_plans(id),
    ADD COLUMN next_billing text CHECK (next_billing IN ('Monthly', 'Termly', 'Annual')),
    ADD CONSTRAINT access_subscriptions_next_change CHECK ((next_plan_id IS NULL) = (next_billing IS NULL));

-- +goose Down
ALTER TABLE access_subscriptions DROP CONSTRAINT access_subscriptions_next_change, DROP COLUMN next_billing, DROP COLUMN next_plan_id;
DROP TABLE access_pass_orders;
