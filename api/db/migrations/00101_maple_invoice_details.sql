-- +goose Up
-- The rest of what the design's Invoices page shows and does (9 Dec 2026): invoices in UGX, KES or USD, recurring
-- invoices and payment terms; Maple's customers and price list for the Create Invoice dialog; reminders; payment
-- links a payer opens without signing in, and the provider payments made from them. Plus the figures a page brings
-- forward from before its records (maple_brought_forward), so a page shows its whole books, not only the rows here.

-- Amounts are now in the invoice's currency, in its smallest unit: whole shillings for UGX, cents for KES and USD.
-- (The page shows KES in whole shillings, as the design does; converted prices can still carry cents.)
-- ugx_rate is how many shillings one unit of the currency was worth when the invoice was raised, for the totals.
ALTER TABLE maple_invoices
    ADD COLUMN currency  text NOT NULL DEFAULT 'UGX' CHECK (currency IN ('UGX', 'KES', 'USD')),
    ADD COLUMN ugx_rate  numeric(20, 10) NOT NULL DEFAULT 1 CHECK (ugx_rate > 0),
    ADD COLUMN recurring boolean NOT NULL DEFAULT false,
    ADD COLUMN terms     text NOT NULL DEFAULT 'Net 14' CHECK (char_length(terms) BETWEEN 1 AND 40),
    ADD CONSTRAINT maple_invoices_rate_for_ugx CHECK (currency <> 'UGX' OR ugx_rate = 1);
ALTER TABLE maple_invoices RENAME COLUMN discount_ugx TO discount_minor;
ALTER TABLE maple_invoice_lines RENAME COLUMN unit_price_ugx TO unit_price_minor;
ALTER TABLE maple_invoice_payments RENAME COLUMN amount_ugx TO amount_minor;
ALTER TABLE maple_invoice_credits RENAME COLUMN amount_ugx TO amount_minor;

-- A learner under 18 is billed to their guardian, but a draft can wait until the guardian is known.
ALTER TABLE maple_invoices DROP CONSTRAINT maple_invoices_check2,
    ADD CONSTRAINT maple_invoices_minor_billed_to_guardian
        CHECK (draft OR kind <> 'Student' OR learner_age IS NULL OR learner_age >= 18 OR guardian <> '');

-- The design's payment methods: cash is paid at the school.
ALTER TABLE maple_invoice_payments DROP CONSTRAINT maple_invoice_payments_method_check;
UPDATE maple_invoice_payments SET method = 'Cash at school' WHERE method = 'Cash';
ALTER TABLE maple_invoice_payments ADD CONSTRAINT maple_invoice_payments_method_check
    CHECK (method IN ('Mobile Money (MoMo)', 'Airtel Money', 'Bank Transfer', 'Card (Flutterwave)', 'Cash at school'));

ALTER TABLE maple_invoice_events DROP CONSTRAINT maple_invoice_events_kind_check;
ALTER TABLE maple_invoice_events ADD CONSTRAINT maple_invoice_events_kind_check
    CHECK (kind IN ('created', 'issued', 'payment', 'credit', 'reminder', 'link'));

-- Who Maple bills: schools and independent learners. A learner's age decides who is billed (under 18, a guardian);
-- reminders go to the email address, when there is one.
CREATE TABLE maple_customers (
    id          bigserial PRIMARY KEY,
    name        text NOT NULL UNIQUE CHECK (char_length(name) BETWEEN 1 AND 120),
    kind        text NOT NULL CHECK (kind IN ('Institution', 'Student')),
    place       text NOT NULL DEFAULT '' CHECK (char_length(place) <= 60),
    contact     text NOT NULL DEFAULT '' CHECK (char_length(contact) <= 160),
    email       text NOT NULL DEFAULT '' CHECK (email = '' OR email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'),
    learner_age smallint CHECK (learner_age BETWEEN 5 AND 99),
    guardian    text NOT NULL DEFAULT '' CHECK (char_length(guardian) <= 120),
    CHECK (kind = 'Student' OR learner_age IS NULL)
);

-- What Maple bills for, at list prices in UGX, in the order the dialog offers them.
CREATE TABLE maple_price_list (
    id        bigserial PRIMARY KEY,
    item      text NOT NULL UNIQUE CHECK (char_length(item) BETWEEN 1 AND 120),
    kind      text NOT NULL CHECK (kind IN ('Institution', 'Student')),
    price_ugx bigint NOT NULL CHECK (price_ugx BETWEEN 1 AND 10000000000),
    position  smallint NOT NULL UNIQUE CHECK (position BETWEEN 1 AND 500)
);

-- How much one shilling is worth in each other currency Maple invoices in.
CREATE TABLE maple_fx_rates (
    currency   text PRIMARY KEY CHECK (currency IN ('KES', 'USD')),
    per_ugx    numeric(12, 8) NOT NULL CHECK (per_ugx > 0),
    updated_on date NOT NULL DEFAULT current_date
);

-- A private link to pay one invoice without signing in (/pay/m<token>). Only the token's hash is kept.
CREATE TABLE maple_invoice_links (
    id          bigserial PRIMARY KEY,
    token_hash  bytea NOT NULL UNIQUE CHECK (octet_length(token_hash) = 32),
    invoice_id  bigint NOT NULL REFERENCES maple_invoices (id) ON DELETE CASCADE,
    issued_by   bigint REFERENCES accounts_user (id) ON DELETE SET NULL,
    expires_at  timestamptz NOT NULL,
    created_at  timestamptz NOT NULL DEFAULT now(),
    CHECK (expires_at > created_at)
);
CREATE INDEX maple_invoice_links_invoice ON maple_invoice_links (invoice_id);

-- A mobile money or card payment started from a link: pending until the provider confirms it, when the invoice gets
-- its payment and receipt.
CREATE TABLE maple_link_payments (
    id                 bigserial PRIMARY KEY,
    link_id            bigint NOT NULL REFERENCES maple_invoice_links (id) ON DELETE CASCADE,
    invoice_id         bigint NOT NULL REFERENCES maple_invoices (id) ON DELETE CASCADE,
    amount_minor       bigint NOT NULL CHECK (amount_minor > 0),
    currency           text NOT NULL CHECK (currency IN ('UGX', 'KES', 'USD')),
    method             text NOT NULL CHECK (method IN ('mtn_momo', 'airtel_money', 'card')),
    payer_phone        text NOT NULL DEFAULT '' CHECK (char_length(payer_phone) <= 20),
    provider           text NOT NULL,
    provider_reference text,
    idempotency_key    text NOT NULL CHECK (char_length(idempotency_key) BETWEEN 1 AND 100),
    status             text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'successful', 'failed')),
    failure_reason     text NOT NULL DEFAULT '',
    receipt            text,
    created_at         timestamptz NOT NULL DEFAULT now(),
    completed_at       timestamptz,
    UNIQUE (provider, provider_reference),
    UNIQUE (link_id, idempotency_key)
);

-- Figures a Maple Command page brings forward from before the records it holds: what Maple's books already counted
-- (invoices raised, money received) when they moved here. A page's figure is what it brought forward plus what its
-- records add. period is a month (YYYY-MM) or 'all'.
CREATE TABLE maple_brought_forward (
    page    text NOT NULL CHECK (page ~ '^[a-z][a-z-]{1,40}$'),
    measure text NOT NULL CHECK (measure ~ '^[a-z][a-z_:-]{0,60}$'),
    period  text NOT NULL CHECK (period ~ '^(all|[0-9]{4}-[0-9]{2})$'),
    amount  bigint NOT NULL,
    PRIMARY KEY (page, measure, period)
);

-- +goose Down
DROP TABLE maple_brought_forward;
DROP TABLE maple_link_payments;
DROP TABLE maple_invoice_links;
DROP TABLE maple_fx_rates;
DROP TABLE maple_price_list;
DROP TABLE maple_customers;
ALTER TABLE maple_invoice_events DROP CONSTRAINT maple_invoice_events_kind_check;
DELETE FROM maple_invoice_events WHERE kind IN ('reminder', 'link');
ALTER TABLE maple_invoice_events ADD CONSTRAINT maple_invoice_events_kind_check CHECK (kind IN ('created', 'issued', 'payment', 'credit'));
ALTER TABLE maple_invoice_payments DROP CONSTRAINT maple_invoice_payments_method_check;
UPDATE maple_invoice_payments SET method = 'Cash' WHERE method = 'Cash at school';
ALTER TABLE maple_invoice_payments ADD CONSTRAINT maple_invoice_payments_method_check
    CHECK (method IN ('Mobile Money (MoMo)', 'Airtel Money', 'Bank Transfer', 'Card (Flutterwave)', 'Cash'));
DELETE FROM maple_invoices WHERE draft AND kind = 'Student' AND learner_age < 18 AND guardian = '';
ALTER TABLE maple_invoices DROP CONSTRAINT maple_invoices_minor_billed_to_guardian,
    ADD CONSTRAINT maple_invoices_check2 CHECK (kind <> 'Student' OR learner_age IS NULL OR learner_age >= 18 OR guardian <> '');
ALTER TABLE maple_invoice_credits RENAME COLUMN amount_minor TO amount_ugx;
ALTER TABLE maple_invoice_payments RENAME COLUMN amount_minor TO amount_ugx;
ALTER TABLE maple_invoice_lines RENAME COLUMN unit_price_minor TO unit_price_ugx;
ALTER TABLE maple_invoices RENAME COLUMN discount_minor TO discount_ugx;
DELETE FROM maple_invoices WHERE currency <> 'UGX';
ALTER TABLE maple_invoices DROP CONSTRAINT maple_invoices_rate_for_ugx,
    DROP COLUMN terms, DROP COLUMN recurring, DROP COLUMN ugx_rate, DROP COLUMN currency;
