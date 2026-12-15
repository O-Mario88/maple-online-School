-- +goose Up
-- The school admin's Subscription & Billing page (mobile/src/features/school/subscription): what each published
-- version of a school plan costs a term and includes, the version a school's contract keeps, a cheaper plan waiting
-- for the renewal, the school's billing contact, invoice email and tax number, what an upgrade during a term charges
-- on the next invoice, and which of Maple's invoices are a school's and for which term.

-- One published version of a school plan. A school's contract names a version, so a later price never changes it.
CREATE TABLE school_plan_versions (
    plan_id          text   NOT NULL REFERENCES access_plans(id),
    version          text   NOT NULL CHECK (version ~ '^[0-9]{4}-[0-9]{2}$'),
    price_term_minor bigint NOT NULL CHECK (price_term_minor > 0),
    learners         int    NOT NULL CHECK (learners > 0),
    live_sessions    int    NOT NULL CHECK (live_sessions >= 0),
    storage_gb       int    NOT NULL CHECK (storage_gb >= 0),
    streaming_gb     int    NOT NULL CHECK (streaming_gb >= 0),
    effective        date   NOT NULL,
    PRIMARY KEY (plan_id, version)
);

ALTER TABLE access_subscriptions
    ADD COLUMN plan_version      text,
    ADD COLUMN next_plan_version text,
    ADD COLUMN billing_contact   text NOT NULL DEFAULT '' CHECK (length(billing_contact) <= 120),
    ADD COLUMN billing_email     text NOT NULL DEFAULT '' CHECK (billing_email = '' OR billing_email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'),
    ADD COLUMN tin               text NOT NULL DEFAULT '' CHECK (tin = '' OR tin ~ '^[0-9][0-9-]{5,18}$'),
    ADD CONSTRAINT access_subscriptions_plan_version_fkey FOREIGN KEY (plan_id, plan_version) REFERENCES school_plan_versions (plan_id, version),
    ADD CONSTRAINT access_subscriptions_next_plan_version_fkey FOREIGN KEY (next_plan_id, next_plan_version) REFERENCES school_plan_versions (plan_id, version),
    DROP CONSTRAINT access_subscriptions_pay_method_check,
    ADD CONSTRAINT access_subscriptions_pay_method_check CHECK (pay_method IN ('mtn_momo', 'airtel_money', 'card', 'bank_transfer'));

-- A school's request for extra learner seats, a change to its billing details and a waiting plan change it cancels
-- are part of its history.
ALTER TABLE access_subscription_events
    DROP CONSTRAINT access_subscription_events_kind_check,
    ADD CONSTRAINT access_subscription_events_kind_check CHECK (kind IN ('created', 'upgrade', 'downgrade', 'renewed', 'cancelled',
        'recovered', 'retry', 'suspended', 'reminder', 'seat_request', 'billing', 'change_cancelled'));

-- What an upgrade during a term costs for the rest of it, waiting for the school's next invoice; invoice_id is the
-- invoice it went on.
CREATE TABLE school_plan_charges (
    id              bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    subscription_id bigint      NOT NULL REFERENCES access_subscriptions(id) ON DELETE CASCADE,
    amount_minor    bigint      NOT NULL CHECK (amount_minor > 0),
    note            text        NOT NULL CHECK (length(note) BETWEEN 1 AND 200),
    invoice_id      bigint      REFERENCES maple_invoices(id) ON DELETE SET NULL,
    created_by      bigint      REFERENCES accounts_user(id) ON DELETE SET NULL,
    created_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX school_plan_charges_open ON school_plan_charges (subscription_id) WHERE invoice_id IS NULL;

-- The school an institution invoice is for, and the term it bills, such as "Term 3 2026".
ALTER TABLE maple_invoices
    ADD COLUMN school_id bigint REFERENCES institutions_institution(id),
    ADD COLUMN period    text NOT NULL DEFAULT '' CHECK (length(period) <= 40),
    ADD CONSTRAINT maple_invoices_school_kind CHECK (school_id IS NULL OR kind = 'Institution');
CREATE INDEX maple_invoices_school ON maple_invoices (school_id, issued_on DESC) WHERE school_id IS NOT NULL;

-- +goose Down
DROP INDEX maple_invoices_school;
ALTER TABLE maple_invoices DROP CONSTRAINT maple_invoices_school_kind, DROP COLUMN period, DROP COLUMN school_id;
DROP TABLE school_plan_charges;
DELETE FROM access_subscription_events WHERE kind IN ('seat_request', 'billing', 'change_cancelled');
ALTER TABLE access_subscription_events
    DROP CONSTRAINT access_subscription_events_kind_check,
    ADD CONSTRAINT access_subscription_events_kind_check CHECK (kind IN ('created', 'upgrade', 'downgrade', 'renewed', 'cancelled',
        'recovered', 'retry', 'suspended', 'reminder'));
UPDATE access_subscriptions SET pay_method = 'mtn_momo' WHERE pay_method = 'bank_transfer';
ALTER TABLE access_subscriptions
    DROP CONSTRAINT access_subscriptions_pay_method_check,
    ADD CONSTRAINT access_subscriptions_pay_method_check CHECK (pay_method IN ('mtn_momo', 'airtel_money', 'card')),
    DROP CONSTRAINT access_subscriptions_next_plan_version_fkey,
    DROP CONSTRAINT access_subscriptions_plan_version_fkey,
    DROP COLUMN tin, DROP COLUMN billing_email, DROP COLUMN billing_contact, DROP COLUMN next_plan_version, DROP COLUMN plan_version;
DROP TABLE school_plan_versions;
