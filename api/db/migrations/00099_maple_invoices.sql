-- +goose Up
-- Maple's own invoices (Maple Command › Finance › Invoices): what Maple bills schools and independent learners, in
-- UGX. Not a school's invoices to its learners (fin_invoices). The status isn't stored: the API works it out from the
-- draft flag, the due date, the payments and the credit notes.
CREATE TABLE maple_invoices (
    id            bigserial PRIMARY KEY,
    number        text NOT NULL UNIQUE CHECK (number ~ '^INV-[0-9]{8}-[0-9]{3}$'),
    kind          text NOT NULL CHECK (kind IN ('Institution', 'Student')),
    customer      text NOT NULL CHECK (char_length(customer) BETWEEN 1 AND 120),
    place         text NOT NULL DEFAULT '' CHECK (char_length(place) <= 60),
    description   text NOT NULL DEFAULT '' CHECK (char_length(description) <= 160),
    contact       text NOT NULL DEFAULT '' CHECK (char_length(contact) <= 160),
    notes         text NOT NULL DEFAULT '' CHECK (char_length(notes) <= 400),
    issued_on     date NOT NULL,
    due_on        date NOT NULL CHECK (due_on >= issued_on),
    draft         boolean NOT NULL DEFAULT false,
    discount_ugx  bigint NOT NULL DEFAULT 0 CHECK (discount_ugx >= 0),
    -- VAT at 18%, or none: tuition is exempt.
    tax_pct       smallint NOT NULL DEFAULT 0 CHECK (tax_pct IN (0, 18)),
    -- An independent learner's age decides who is billed: under 18, their parent or guardian.
    learner_age   smallint CHECK (learner_age BETWEEN 5 AND 99),
    guardian      text NOT NULL DEFAULT '' CHECK (char_length(guardian) <= 120),
    created_at    timestamptz NOT NULL DEFAULT now(),
    CHECK (kind = 'Student' OR learner_age IS NULL),
    CHECK (kind <> 'Student' OR learner_age IS NULL OR learner_age >= 18 OR guardian <> '')
);
CREATE INDEX maple_invoices_issued ON maple_invoices (issued_on DESC, number DESC);

CREATE TABLE maple_invoice_lines (
    id              bigserial PRIMARY KEY,
    invoice_id      bigint NOT NULL REFERENCES maple_invoices (id) ON DELETE CASCADE,
    position        smallint NOT NULL CHECK (position BETWEEN 1 AND 50),
    description     text NOT NULL CHECK (char_length(description) BETWEEN 1 AND 160),
    qty             integer NOT NULL CHECK (qty BETWEEN 1 AND 100000),
    unit_price_ugx  bigint NOT NULL CHECK (unit_price_ugx BETWEEN 0 AND 10000000000),
    UNIQUE (invoice_id, position)
);

-- A payment received against an invoice, full or part, with its receipt number.
CREATE TABLE maple_invoice_payments (
    id          bigserial PRIMARY KEY,
    invoice_id  bigint NOT NULL REFERENCES maple_invoices (id) ON DELETE CASCADE,
    receipt     text NOT NULL UNIQUE CHECK (receipt ~ '^RCT-[0-9]{8}-[0-9]{3}-[0-9]{1,3}$'),
    amount_ugx  bigint NOT NULL CHECK (amount_ugx > 0),
    method      text NOT NULL CHECK (method IN ('Mobile Money (MoMo)', 'Airtel Money', 'Bank Transfer', 'Card (Flutterwave)', 'Cash')),
    paid_on     date NOT NULL
);
CREATE INDEX maple_invoice_payments_invoice ON maple_invoice_payments (invoice_id, id);

-- A credit note takes an amount off what is owed; it always has a reason.
CREATE TABLE maple_invoice_credits (
    id          bigserial PRIMARY KEY,
    invoice_id  bigint NOT NULL REFERENCES maple_invoices (id) ON DELETE CASCADE,
    number      text NOT NULL UNIQUE CHECK (number ~ '^CN-[0-9]{8}-[0-9]{3}-[0-9]{1,3}$'),
    amount_ugx  bigint NOT NULL CHECK (amount_ugx > 0),
    reason      text NOT NULL CHECK (char_length(reason) BETWEEN 1 AND 300),
    issued_on   date NOT NULL
);
CREATE INDEX maple_invoice_credits_invoice ON maple_invoice_credits (invoice_id, id);

-- Who did what to an invoice, and when; the name and the words are kept as they were at the time.
CREATE TABLE maple_invoice_events (
    id          bigserial PRIMARY KEY,
    invoice_id  bigint NOT NULL REFERENCES maple_invoices (id) ON DELETE CASCADE,
    by_user_id  bigint REFERENCES accounts_user (id) ON DELETE SET NULL,
    by_name     text NOT NULL CHECK (char_length(by_name) BETWEEN 1 AND 120),
    kind        text NOT NULL CHECK (kind IN ('created', 'issued', 'payment', 'credit')),
    action      text NOT NULL CHECK (char_length(action) BETWEEN 1 AND 400),
    at          timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX maple_invoice_events_invoice ON maple_invoice_events (invoice_id, at DESC, id DESC);

-- +goose Down
DROP TABLE maple_invoice_events;
DROP TABLE maple_invoice_credits;
DROP TABLE maple_invoice_payments;
DROP TABLE maple_invoice_lines;
DROP TABLE maple_invoices;
