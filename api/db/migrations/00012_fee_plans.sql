-- +goose Up
-- A term's installment plan: what share of each invoice falls due on which day. A learner is in
-- arrears once they have paid less than the share already due. Without a plan, the invoice's own
-- due date applies.
CREATE TABLE fin_installments (
    id        bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    school_id bigint NOT NULL REFERENCES institutions_institution(id),
    term_id   bigint NOT NULL REFERENCES scheduling_academicterm(id),
    position  int    NOT NULL CHECK (position BETWEEN 1 AND 12),
    title     text   NOT NULL CHECK (length(title) BETWEEN 1 AND 80),
    due_date  date   NOT NULL,
    percent   int    NOT NULL CHECK (percent BETWEEN 1 AND 100),
    UNIQUE (school_id, term_id, position)
);

-- Scholarships and bursaries: a share of a learner's tuition (or all their fees) the school waives.
-- Awarding one posts a journal (bursary expense against the learner's receivable), so an invoice's
-- balance is its total less payments less awards.
CREATE TABLE fin_bursaries (
    id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    school_id    bigint  NOT NULL REFERENCES institutions_institution(id),
    name         text    NOT NULL CHECK (length(name) BETWEEN 1 AND 80),
    percent      int     NOT NULL CHECK (percent BETWEEN 1 AND 100),
    applies_to   text    NOT NULL CHECK (applies_to IN ('tuition', 'all')),
    budget_minor bigint  NOT NULL CHECK (budget_minor > 0),
    currency     char(3) NOT NULL,
    created_by   bigint  REFERENCES accounts_user(id),
    created_at   timestamptz NOT NULL DEFAULT now(),
    UNIQUE (school_id, name)
);

CREATE TABLE fin_bursary_awards (
    id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    bursary_id   bigint NOT NULL REFERENCES fin_bursaries(id),
    invoice_id   bigint NOT NULL REFERENCES fin_invoices(id),
    student_id   bigint NOT NULL REFERENCES accounts_user(id),
    amount_minor bigint NOT NULL CHECK (amount_minor > 0),
    journal_id   bigint NOT NULL REFERENCES fin_journals(id),
    awarded_by   bigint REFERENCES accounts_user(id),
    created_at   timestamptz NOT NULL DEFAULT now(),
    UNIQUE (bursary_id, invoice_id)
);
CREATE INDEX fin_bursary_awards_invoice ON fin_bursary_awards (invoice_id);

-- +goose Down
DROP TABLE fin_bursary_awards;
DROP TABLE fin_bursaries;
DROP TABLE fin_installments;
