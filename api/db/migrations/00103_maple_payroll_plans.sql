-- What Maple Command's Corporate Payroll page shows beyond its staff and monthly runs: a year-end bonus run (a run
-- of kind 'bonus' with the amount it pays out), the payroll calendar, the statutory payments made for a month with
-- their payment reference, each person's email address for their payslip, and a log of who looked at whose pay.
-- The company's figures from before the staff held here are what the page brings forward (maple_brought_forward,
-- page 'payroll').

-- +goose Up
ALTER TABLE maple_payroll_runs DROP CONSTRAINT maple_payroll_runs_period_key;
ALTER TABLE maple_payroll_runs
    ADD COLUMN kind       text NOT NULL DEFAULT 'salary' CHECK (kind IN ('salary', 'bonus')),
    ADD COLUMN amount_ugx bigint CHECK (amount_ugx > 0),
    ADD CONSTRAINT maple_payroll_runs_period_kind_key UNIQUE (period, kind),
    -- A salary run counts its staff; a bonus run pays out the amount set for it.
    ADD CONSTRAINT maple_payroll_runs_bonus_amount CHECK ((kind = 'bonus') = (amount_ugx IS NOT NULL));

ALTER TABLE maple_staff
    ADD COLUMN email text NOT NULL DEFAULT '' CHECK (email = '' OR email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$');

-- When each coming payroll is run, in the order the page lists them.
CREATE TABLE maple_payroll_calendar (
    label    text PRIMARY KEY CHECK (char_length(label) BETWEEN 1 AND 80),
    run_on   date NOT NULL,
    position integer NOT NULL DEFAULT 0
);

-- PAYE, WHT and NSSF paid to URA and NSSF for a month's payroll, with the payment reference (PRN).
CREATE TABLE maple_statutory_payments (
    period          date PRIMARY KEY CHECK (extract(day FROM period) = 1),
    reference       text NOT NULL CHECK (char_length(reference) BETWEEN 1 AND 40),
    amount_ugx      bigint NOT NULL CHECK (amount_ugx >= 0),
    paid_by_user_id bigint REFERENCES accounts_user (id) ON DELETE SET NULL,
    paid_by         text NOT NULL CHECK (char_length(paid_by) BETWEEN 1 AND 120),
    paid_at         timestamptz NOT NULL DEFAULT now()
);

-- Who looked at pay and when: one person's payslip, every salary on the register (staff_id empty), or a payslip
-- sent to its owner.
CREATE TABLE maple_payroll_access (
    id         bigserial PRIMARY KEY,
    by_user_id bigint REFERENCES accounts_user (id) ON DELETE SET NULL,
    by_name    text NOT NULL CHECK (char_length(by_name) BETWEEN 1 AND 120),
    staff_id   bigint REFERENCES maple_staff (id) ON DELETE CASCADE,
    action     text NOT NULL CHECK (action IN ('payslip_viewed', 'salaries_shown', 'payslip_sent')),
    at         timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX maple_payroll_access_at ON maple_payroll_access (at DESC);

-- +goose Down
DROP TABLE maple_payroll_access;
DROP TABLE maple_statutory_payments;
DROP TABLE maple_payroll_calendar;
ALTER TABLE maple_staff DROP COLUMN email;
DELETE FROM maple_payroll_runs WHERE kind = 'bonus';
ALTER TABLE maple_payroll_runs
    DROP CONSTRAINT maple_payroll_runs_bonus_amount,
    DROP CONSTRAINT maple_payroll_runs_period_kind_key,
    DROP COLUMN amount_ugx,
    DROP COLUMN kind;
ALTER TABLE maple_payroll_runs ADD CONSTRAINT maple_payroll_runs_period_key UNIQUE (period);
