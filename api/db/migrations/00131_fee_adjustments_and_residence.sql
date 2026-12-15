-- +goose Up
-- A fee adjustment waives part of an invoice for a stated reason (a sibling discount, a partial scholarship the
-- board agreed). Like a bursary award it posts a journal (Dr bursaries and discounts, Cr fees receivable) and counts
-- as credited on the invoice; cancelling the invoice reverses it. Nothing is edited: a wrong adjustment is undone by
-- its reversal.
CREATE TABLE fin_fee_adjustments (
    id                  bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    school_id           bigint      NOT NULL REFERENCES institutions_institution(id),
    invoice_id          bigint      NOT NULL REFERENCES fin_invoices(id),
    student_id          bigint      NOT NULL REFERENCES accounts_user(id),
    amount_minor        bigint      NOT NULL CHECK (amount_minor > 0),
    reason              text        NOT NULL CHECK (length(reason) BETWEEN 5 AND 300),
    journal_id          bigint      NOT NULL REFERENCES fin_journals(id),
    adjusted_by         bigint      REFERENCES accounts_user(id),
    created_at          timestamptz NOT NULL DEFAULT now(),
    reversed_at         timestamptz,
    reversal_journal_id bigint      REFERENCES fin_journals(id)
);
CREATE INDEX fin_fee_adjustments_invoice ON fin_fee_adjustments (invoice_id);

-- Whether a learner boards or comes daily: the Student Ledger shows it, and a boarding fee is N/A for a day scholar.
ALTER TABLE accounts_studentprofile
    ADD COLUMN residence text NOT NULL DEFAULT 'day' CHECK (residence IN ('day', 'boarding'));

-- The reference on a payment the bursar records: the bank slip's or the mobile money transaction's own number. It is
-- the payer's bank's or network's, so it is unique only within its school (provider_reference stays the gateway's).
ALTER TABLE fin_payments ADD COLUMN payer_reference text CHECK (length(payer_reference) <= 60);
CREATE UNIQUE INDEX fin_payments_payer_reference ON fin_payments (school_id, method, payer_reference) WHERE payer_reference IS NOT NULL;

-- +goose Down
DROP INDEX fin_payments_payer_reference;
ALTER TABLE fin_payments DROP COLUMN payer_reference;
ALTER TABLE accounts_studentprofile DROP COLUMN residence;
DROP TABLE fin_fee_adjustments;
