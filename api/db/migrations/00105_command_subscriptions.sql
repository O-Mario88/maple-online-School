-- +goose Up
-- Maple Command's Subscription Management page (mobile/src/features/command/finance/SubscriptionsViews.tsx):
-- what each plan includes and how it is priced, each subscription's billing cycle, start, renewal,
-- failed payments and cancellation, the payer's picture and reference, the subscription's history,
-- and the failed payments Maple asks a provider to collect again.

-- A school plan is priced per learner (the plans on the public schools page) unless it is priced per
-- school (Launch, Growth and Enterprise, which Maple Command sells); learners' and teachers' plans are
-- each one person's.
ALTER TABLE access_plans
    ADD COLUMN per_school boolean NOT NULL DEFAULT false,
    ADD COLUMN summary    text    NOT NULL DEFAULT '' CHECK (length(summary) <= 120),
    ADD CONSTRAINT access_plans_per_school_check CHECK (NOT per_school OR payer = 'school');

ALTER TABLE access_subscriptions
    ADD COLUMN billing         text   NOT NULL DEFAULT 'Monthly' CHECK (billing IN ('Monthly', 'Termly', 'Annual')),
    ADD COLUMN started_on      date,
    ADD COLUMN renews_on       date,
    ADD COLUMN failed_attempts int    NOT NULL DEFAULT 0 CHECK (failed_attempts BETWEEN 0 AND 10),
    ADD COLUMN cancelled_on    date,
    ADD COLUMN cancel_reason   text   NOT NULL DEFAULT '' CHECK (length(cancel_reason) <= 300),
    ADD COLUMN reference       text   NOT NULL DEFAULT '' CHECK (reference = '' OR reference ~ '^[A-Z]{3}-[0-9]{5,6}$'),
    ADD COLUMN photo_key       text   NOT NULL DEFAULT '' CHECK (photo_key = '' OR photo_key ~ '^[a-z0-9][a-z0-9/._-]*$'),
    -- How the payer pays, so a failed payment can be collected again the same way.
    ADD COLUMN pay_method      text   NOT NULL DEFAULT 'mtn_momo' CHECK (pay_method IN ('mtn_momo', 'airtel_money', 'card')),
    ADD COLUMN pay_phone       text   NOT NULL DEFAULT '' CHECK (pay_phone = '' OR pay_phone ~ '^\+?[0-9]{9,15}$'),
    ADD CONSTRAINT access_subscriptions_cancel_reason CHECK (cancelled_on IS NULL OR cancel_reason <> '');
CREATE UNIQUE INDEX access_subscriptions_reference ON access_subscriptions (reference) WHERE reference <> '';

-- What happened to a subscription, newest first on the page. amount_ugx is the prorated charge (an
-- upgrade), the credit (a downgrade) or the monthly value lost (a cancellation).
CREATE TABLE access_subscription_events (
    id              bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    subscription_id bigint      NOT NULL REFERENCES access_subscriptions(id) ON DELETE CASCADE,
    kind            text        NOT NULL CHECK (kind IN ('created', 'upgrade', 'downgrade', 'renewed', 'cancelled',
                                                         'recovered', 'retry', 'suspended', 'reminder')),
    amount_ugx      bigint      NOT NULL DEFAULT 0 CHECK (amount_ugx >= 0),
    note            text        NOT NULL CHECK (length(note) BETWEEN 1 AND 200),
    at              timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX access_subscription_events_at ON access_subscription_events (at DESC, id DESC);

-- A failed payment Maple asked a provider to collect again; the provider's signed confirmation settles it.
CREATE TABLE access_payment_retries (
    id              bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    subscription_id bigint      NOT NULL REFERENCES access_subscriptions(id) ON DELETE CASCADE,
    amount_minor    bigint      NOT NULL CHECK (amount_minor > 0),
    currency        char(3)     NOT NULL DEFAULT 'UGX',
    provider        text        NOT NULL,
    provider_ref    text        NOT NULL UNIQUE,
    status          text        NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'failed')),
    reason          text        NOT NULL DEFAULT '',
    created_at      timestamptz NOT NULL DEFAULT now(),
    settled_at      timestamptz
);
-- One collection at a time for a subscription.
CREATE UNIQUE INDEX access_payment_retries_open ON access_payment_retries (subscription_id) WHERE status = 'pending';

-- Figures brought forward per plan are named after the plan, whose id may hold digits.
ALTER TABLE maple_brought_forward DROP CONSTRAINT maple_brought_forward_measure_check,
    ADD CONSTRAINT maple_brought_forward_measure_check CHECK (measure ~ '^[a-z][a-z0-9_:-]{0,60}$');

-- +goose Down
DELETE FROM maple_brought_forward WHERE measure ~ '[0-9]';
ALTER TABLE maple_brought_forward DROP CONSTRAINT maple_brought_forward_measure_check,
    ADD CONSTRAINT maple_brought_forward_measure_check CHECK (measure ~ '^[a-z][a-z_:-]{0,60}$');
DROP TABLE access_payment_retries;
DROP TABLE access_subscription_events;
DROP INDEX access_subscriptions_reference;
ALTER TABLE access_subscriptions
    DROP CONSTRAINT access_subscriptions_cancel_reason,
    DROP COLUMN pay_phone, DROP COLUMN pay_method, DROP COLUMN photo_key, DROP COLUMN reference, DROP COLUMN cancel_reason, DROP COLUMN cancelled_on,
    DROP COLUMN failed_attempts, DROP COLUMN renews_on, DROP COLUMN started_on, DROP COLUMN billing;
ALTER TABLE access_plans DROP CONSTRAINT access_plans_per_school_check, DROP COLUMN summary, DROP COLUMN per_school;
