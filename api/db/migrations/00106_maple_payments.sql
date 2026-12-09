-- +goose Up
-- Maple Command's Payment Transactions Centre (mobile/src/features/command/finance/TransactionsViews.tsx):
-- the money Maple's own gateways take — subscriptions, learner plans, subject purchases, and fees parents pay
-- through Maple for schools that don't keep their fees on Maple — and payments received outside the gateways,
-- with what was refunded through the provider. Fees a school keeps on Maple stay in fin_payments; the page
-- shows them beside these.

CREATE TABLE maple_payments (
    id              bigserial PRIMARY KEY,
    reference       text        NOT NULL UNIQUE CHECK (reference ~ '^[A-Za-z0-9][A-Za-z0-9-]{2,39}$'),
    at              timestamptz NOT NULL DEFAULT now(),
    customer        text        NOT NULL CHECK (length(customer) BETWEEN 1 AND 120),
    customer_kind   text        NOT NULL CHECK (customer_kind IN ('Institution', 'Learner', 'Parent')),
    customer_ref    text        NOT NULL DEFAULT '' CHECK (length(customer_ref) <= 20),
    email           text        NOT NULL DEFAULT '' CHECK (length(email) <= 254),
    photo_key       text        NOT NULL DEFAULT '',
    type            text        NOT NULL CHECK (type IN ('Subscription', 'Learner Plan', 'Subject Purchase', 'School Fee', 'Manual Payment')),
    -- provider is the name the page shows (Stripe, Mobile Money, Bank Transfer, Cash ...); gateway is the
    -- provider Maple charged through (empty for money received outside the gateways).
    provider        text        NOT NULL CHECK (length(provider) BETWEEN 1 AND 40),
    gateway         text        NOT NULL DEFAULT '',
    gateway_ref     text,
    method          text        NOT NULL DEFAULT '' CHECK (method IN ('', 'mtn_momo', 'airtel_money', 'card')),
    phone           text        NOT NULL DEFAULT '',
    amount_ugx      bigint      NOT NULL CHECK (amount_ugx > 0),
    status          text        NOT NULL CHECK (status IN ('Successful', 'Pending', 'Failed', 'Refunded', 'Chargeback')),
    refunded_ugx    bigint      NOT NULL DEFAULT 0,
    settled         boolean     NOT NULL DEFAULT false,
    reason          text        NOT NULL DEFAULT '' CHECK (length(reason) <= 200),
    subscription_id bigint      REFERENCES access_subscriptions(id) ON DELETE SET NULL,
    recorded_by     bigint      REFERENCES accounts_user(id) ON DELETE SET NULL,
    CHECK (refunded_ugx BETWEEN 0 AND amount_ugx),
    UNIQUE (gateway, gateway_ref)
);
CREATE INDEX maple_payments_at ON maple_payments (at DESC, id DESC);

CREATE TABLE maple_payment_refunds (
    id          bigserial PRIMARY KEY,
    payment_id  bigint      NOT NULL REFERENCES maple_payments(id) ON DELETE CASCADE,
    amount_ugx  bigint      NOT NULL CHECK (amount_ugx > 0),
    reason      text        NOT NULL CHECK (length(reason) BETWEEN 1 AND 200),
    gateway_ref text        NOT NULL,
    by_user     bigint      REFERENCES accounts_user(id) ON DELETE SET NULL,
    at          timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX maple_payment_refunds_payment ON maple_payment_refunds (payment_id);

-- +goose Down
DROP TABLE maple_payment_refunds;
DROP TABLE maple_payments;
