-- Maple's own payroll (Maple Command › Finance › Payroll): Maple's staff and their gross pay, every salary change,
-- and the monthly runs. A draft run counts the staff as they are; submitting it keeps each person's pay on the run's
-- lines, and two different admins other than its preparer approve it before it is paid.

-- +goose Up
CREATE TABLE maple_staff (
    id          bigserial PRIMARY KEY,
    ref         text NOT NULL UNIQUE CHECK (ref ~ '^MPL-[0-9]{4}$'),
    name        text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 120),
    department  text NOT NULL CHECK (char_length(department) BETWEEN 1 AND 80),
    employment  text NOT NULL CHECK (employment IN ('permanent', 'contract')),
    gross_ugx   bigint NOT NULL CHECK (gross_ugx > 0),
    photo_key   text NOT NULL DEFAULT '',
    created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE maple_salary_changes (
    id           bigserial PRIMARY KEY,
    staff_id     bigint NOT NULL REFERENCES maple_staff (id) ON DELETE CASCADE,
    effective_on date NOT NULL,
    gross_ugx    bigint NOT NULL CHECK (gross_ugx > 0),
    reason       text NOT NULL CHECK (char_length(reason) BETWEEN 1 AND 200),
    -- Who approved a rise above 20%, or empty.
    approved_by  text NOT NULL DEFAULT '' CHECK (char_length(approved_by) <= 120),
    by_user_id   bigint REFERENCES accounts_user (id) ON DELETE SET NULL,
    created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX maple_salary_changes_staff ON maple_salary_changes (staff_id, effective_on);

CREATE TABLE maple_payroll_runs (
    id                  bigserial PRIMARY KEY,
    -- The first day of the month the run pays.
    period              date NOT NULL UNIQUE CHECK (extract(day FROM period) = 1),
    status              text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'pending', 'approved', 'paid')),
    prepared_by_user_id bigint REFERENCES accounts_user (id) ON DELETE SET NULL,
    prepared_by         text NOT NULL DEFAULT '' CHECK (char_length(prepared_by) <= 120),
    created_at          timestamptz NOT NULL DEFAULT now()
);

-- Each person's pay as the run was submitted.
CREATE TABLE maple_payroll_lines (
    run_id     bigint NOT NULL REFERENCES maple_payroll_runs (id) ON DELETE CASCADE,
    staff_id   bigint NOT NULL REFERENCES maple_staff (id) ON DELETE CASCADE,
    employment text NOT NULL CHECK (employment IN ('permanent', 'contract')),
    gross_ugx  bigint NOT NULL CHECK (gross_ugx > 0),
    PRIMARY KEY (run_id, staff_id)
);

CREATE TABLE maple_payroll_approvals (
    id         bigserial PRIMARY KEY,
    run_id     bigint NOT NULL REFERENCES maple_payroll_runs (id) ON DELETE CASCADE,
    by_user_id bigint REFERENCES accounts_user (id) ON DELETE SET NULL,
    by_name    text NOT NULL CHECK (char_length(by_name) BETWEEN 1 AND 120),
    at         timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX maple_payroll_approvals_run ON maple_payroll_approvals (run_id, at);

-- +goose Down
DROP TABLE maple_payroll_approvals;
DROP TABLE maple_payroll_lines;
DROP TABLE maple_payroll_runs;
DROP TABLE maple_salary_changes;
DROP TABLE maple_staff;
