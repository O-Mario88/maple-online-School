-- +goose Up
-- Schools' payroll runs, paid net only (Edwin's school payroll spec, section 2; phase 29b). The staff register holds
-- each employee's national ID (once per school), TIN, NSSF number, residency, base salary and payout account. A run
-- is the month's lines, worked out when the Bursar prepares it; once someone else approves it, it posts the accrual
-- and the payday split together and neither the run nor its lines change again. Local Service Tax withheld is owed to
-- the local government (lst_payable) and ring-fenced with PAYE and NSSF.
ALTER TABLE fin_accounts DROP CONSTRAINT fin_accounts_role_check;
ALTER TABLE fin_accounts ADD CONSTRAINT fin_accounts_role_check
    CHECK (role IN ('cash', 'bank', 'mobile', 'card', 'receivable', 'fee_income', 'bursary', 'payable',
                    'salaries_expense', 'employer_nssf_expense', 'net_salaries_payable', 'paye_payable', 'nssf_payable',
                    'lst_payable', 'statutory_reserve'));

CREATE TABLE institution_employees (
    id              bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    school_id       bigint      NOT NULL REFERENCES institutions_institution(id) ON DELETE CASCADE,
    full_name       text        NOT NULL CHECK (length(full_name) BETWEEN 2 AND 120),
    national_id     text        NOT NULL CHECK (length(national_id) BETWEEN 5 AND 30),
    tin             text        NOT NULL DEFAULT '' CHECK (tin = '' OR tin ~ '^[0-9]{10}$'),
    nssf_number     text        NOT NULL DEFAULT '' CHECK (length(nssf_number) <= 30),
    residency       text        NOT NULL CHECK (residency IN ('RESIDENT', 'NON_RESIDENT')),
    base_salary_ugx bigint      NOT NULL CHECK (base_salary_ugx >= 0),
    payout_channel  text        NOT NULL CHECK (payout_channel IN ('BANK', 'MOBILE_MONEY')),
    payout_account  text        NOT NULL CHECK (length(payout_account) BETWEEN 5 AND 60),
    active          boolean     NOT NULL DEFAULT true,
    created_by      bigint      NOT NULL REFERENCES accounts_user(id),
    created_at      timestamptz NOT NULL DEFAULT now(),
    UNIQUE (school_id, national_id)
);

CREATE TABLE payroll_runs (
    id                 bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    school_id          bigint      NOT NULL REFERENCES institutions_institution(id) ON DELETE CASCADE,
    month              date        NOT NULL CHECK (extract(day FROM month) = 1),
    status             text        NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'APPROVED')),
    prepared_by        bigint      NOT NULL REFERENCES accounts_user(id),
    prepared_at        timestamptz NOT NULL DEFAULT now(),
    approved_by        bigint      REFERENCES accounts_user(id),
    approved_at        timestamptz,
    accrual_journal_id bigint      REFERENCES fin_journals(id),
    payday_journal_id  bigint      REFERENCES fin_journals(id),
    UNIQUE (school_id, month),
    CONSTRAINT payroll_runs_two_people CHECK (approved_by IS NULL OR approved_by <> prepared_by),
    CONSTRAINT payroll_runs_approved CHECK ((status = 'APPROVED') = (approved_by IS NOT NULL AND approved_at IS NOT NULL
        AND accrual_journal_id IS NOT NULL AND payday_journal_id IS NOT NULL))
);

CREATE TABLE payroll_lines (
    id                bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    run_id            bigint NOT NULL REFERENCES payroll_runs(id),
    employee_id       bigint NOT NULL REFERENCES institution_employees(id),
    residency         text   NOT NULL,
    gross_ugx         bigint NOT NULL CHECK (gross_ugx >= 0),
    lst_ugx           bigint NOT NULL CHECK (lst_ugx >= 0),
    chargeable_ugx    bigint NOT NULL,
    paye_ugx          bigint NOT NULL CHECK (paye_ugx >= 0),
    employee_nssf_ugx bigint NOT NULL CHECK (employee_nssf_ugx >= 0),
    other_ugx         bigint NOT NULL DEFAULT 0 CHECK (other_ugx >= 0),
    net_ugx           bigint NOT NULL CHECK (net_ugx >= 0),
    employer_nssf_ugx bigint NOT NULL CHECK (employer_nssf_ugx >= 0),
    UNIQUE (run_id, employee_id),
    CHECK (chargeable_ugx = gross_ugx - lst_ugx),
    CHECK (net_ugx = gross_ugx - lst_ugx - paye_ugx - employee_nssf_ugx - other_ugx)
);

-- An approved run and its lines are fixed; only the test purge removes them.
-- +goose StatementBegin
CREATE FUNCTION payroll_run_fixed() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    run_status text;
BEGIN
    IF current_setting('maple.ledger_purge', true) = 'on' THEN
        RETURN COALESCE(NEW, OLD);
    END IF;
    IF TG_TABLE_NAME = 'payroll_runs' THEN
        run_status := OLD.status;
    ELSE
        SELECT status INTO run_status FROM payroll_runs WHERE id = COALESCE(OLD.run_id, NEW.run_id);
    END IF;
    IF run_status = 'APPROVED' THEN
        RAISE EXCEPTION 'an approved payroll run is fixed' USING ERRCODE = 'check_violation';
    END IF;
    RETURN COALESCE(NEW, OLD);
END $$;
-- +goose StatementEnd
CREATE TRIGGER payroll_runs_fixed BEFORE UPDATE OR DELETE ON payroll_runs FOR EACH ROW EXECUTE FUNCTION payroll_run_fixed();
CREATE TRIGGER payroll_lines_fixed BEFORE INSERT OR UPDATE OR DELETE ON payroll_lines FOR EACH ROW EXECUTE FUNCTION payroll_run_fixed();

-- +goose Down
DROP TRIGGER payroll_lines_fixed ON payroll_lines;
DROP TRIGGER payroll_runs_fixed ON payroll_runs;
DROP FUNCTION payroll_run_fixed();
DROP TABLE payroll_lines;
DROP TABLE payroll_runs;
DROP TABLE institution_employees;
ALTER TABLE fin_accounts DROP CONSTRAINT fin_accounts_role_check;
ALTER TABLE fin_accounts ADD CONSTRAINT fin_accounts_role_check
    CHECK (role IN ('cash', 'bank', 'mobile', 'card', 'receivable', 'fee_income', 'bursary', 'payable'));
