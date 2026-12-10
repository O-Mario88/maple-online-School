-- +goose Up
-- Accounts Payable (spec part G §37): a school's suppliers with their contacts and payment terms; bills raised
-- against a supplier (never the same supplier invoice twice); and bills paid in parts. Each payment is its own
-- ledger journal (payable debited, the paying account credited), so the expense booked on approval is never doubled.
CREATE TABLE fin_suppliers (
    id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    school_id  bigint      NOT NULL REFERENCES institutions_institution(id),
    name       text        NOT NULL CHECK (length(name) BETWEEN 1 AND 200),
    contact    text        NOT NULL DEFAULT '' CHECK (length(contact) <= 200),
    phone      text        NOT NULL DEFAULT '' CHECK (length(phone) <= 40),
    email      text        NOT NULL DEFAULT '' CHECK (length(email) <= 200),
    address    text        NOT NULL DEFAULT '' CHECK (length(address) <= 500),
    terms_days integer     NOT NULL DEFAULT 0 CHECK (terms_days BETWEEN 0 AND 365),
    status     text        NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
    created_by bigint      REFERENCES accounts_user(id),
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX fin_suppliers_name ON fin_suppliers (school_id, lower(name));

ALTER TABLE fin_bills
    ADD COLUMN supplier_id      bigint REFERENCES fin_suppliers(id),
    ADD COLUMN supplier_invoice text   NOT NULL DEFAULT '' CHECK (length(supplier_invoice) <= 80),
    ADD COLUMN paid_minor       bigint NOT NULL DEFAULT 0;
UPDATE fin_bills SET paid_minor = amount_minor WHERE status = 'paid';
ALTER TABLE fin_bills ADD CONSTRAINT fin_bills_paid_within CHECK (paid_minor BETWEEN 0 AND amount_minor);
CREATE UNIQUE INDEX fin_bills_supplier_invoice ON fin_bills (supplier_id, lower(supplier_invoice))
    WHERE supplier_id IS NOT NULL AND supplier_invoice <> '';

ALTER TABLE fin_bills DROP CONSTRAINT fin_bills_status_check;
ALTER TABLE fin_bills ADD CONSTRAINT fin_bills_status_check CHECK (status IN ('draft', 'pending', 'approved', 'part_paid', 'paid'));
ALTER TABLE fin_bills DROP CONSTRAINT fin_bills_check;
ALTER TABLE fin_bills ADD CONSTRAINT fin_bills_approved_posted
    CHECK ((status IN ('approved', 'part_paid', 'paid')) = (approve_journal_id IS NOT NULL));
ALTER TABLE fin_bills ADD CONSTRAINT fin_bills_paid_in_full CHECK ((status = 'paid') = (paid_minor = amount_minor));

CREATE TABLE fin_bill_payments (
    id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    bill_id      bigint      NOT NULL REFERENCES fin_bills(id),
    amount_minor bigint      NOT NULL CHECK (amount_minor > 0),
    account_id   bigint      NOT NULL REFERENCES fin_accounts(id),
    journal_id   bigint      NOT NULL REFERENCES fin_journals(id),
    paid_by      bigint      REFERENCES accounts_user(id),
    paid_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX fin_bill_payments_bill ON fin_bill_payments (bill_id);
-- A payment, like the journal it posts, is never changed or deleted.
CREATE TRIGGER fin_bill_payments_immutable BEFORE UPDATE OR DELETE ON fin_bill_payments
    FOR EACH ROW EXECUTE FUNCTION fin_immutable();

-- +goose Down
DROP TABLE fin_bill_payments;
ALTER TABLE fin_bills DROP CONSTRAINT fin_bills_paid_in_full;
ALTER TABLE fin_bills DROP CONSTRAINT fin_bills_approved_posted;
UPDATE fin_bills SET status = 'approved' WHERE status = 'part_paid';
ALTER TABLE fin_bills ADD CONSTRAINT fin_bills_check CHECK ((status IN ('approved', 'paid')) = (approve_journal_id IS NOT NULL));
ALTER TABLE fin_bills DROP CONSTRAINT fin_bills_status_check;
ALTER TABLE fin_bills ADD CONSTRAINT fin_bills_status_check CHECK (status IN ('draft', 'pending', 'approved', 'paid'));
DROP INDEX fin_bills_supplier_invoice;
ALTER TABLE fin_bills DROP COLUMN paid_minor, DROP COLUMN supplier_invoice, DROP COLUMN supplier_id;
DROP TABLE fin_suppliers;
