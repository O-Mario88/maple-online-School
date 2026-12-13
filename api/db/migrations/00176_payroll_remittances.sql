-- +goose Up
-- A payroll run's remittance (Edwin's school payroll spec, section 2, journal 3; phase 29c): by the 15th of the next
-- month the school pays URA the PAYE (against URA's payment registration number) and NSSF both shares (against NSSF's
-- receipt), with any Local Service Tax to the local government, out of the statutory reserve. Once per run, kept
-- for good.
CREATE TABLE payroll_remittances (
    run_id       bigint      PRIMARY KEY REFERENCES payroll_runs(id),
    ura_prn      text        NOT NULL CHECK (length(ura_prn) BETWEEN 6 AND 40),
    nssf_receipt text        NOT NULL CHECK (length(nssf_receipt) BETWEEN 3 AND 40),
    journal_id   bigint      NOT NULL REFERENCES fin_journals(id),
    remitted_by  bigint      NOT NULL REFERENCES accounts_user(id),
    remitted_at  timestamptz NOT NULL DEFAULT now()
);

-- +goose StatementBegin
CREATE FUNCTION payroll_remittance_kept() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF current_setting('maple.ledger_purge', true) = 'on' THEN
        RETURN OLD;
    END IF;
    RAISE EXCEPTION 'a payroll remittance is kept as recorded' USING ERRCODE = 'check_violation';
END $$;
-- +goose StatementEnd
CREATE TRIGGER payroll_remittances_kept BEFORE UPDATE OR DELETE ON payroll_remittances FOR EACH ROW EXECUTE FUNCTION payroll_remittance_kept();

-- +goose Down
DROP TRIGGER payroll_remittances_kept ON payroll_remittances;
DROP FUNCTION payroll_remittance_kept();
DROP TABLE payroll_remittances;
