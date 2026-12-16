-- +goose Up
-- A school's PAYE and NSSF deadline alerts (Edwin's school payroll spec, section 5; phase 29e): each approved run not
-- yet remitted alerts from 30 days before its deadline, rising from the Bursar to the Head Teacher and the Director,
-- and twice a day once due. One row per run, day and slot, kept for good.
CREATE TABLE school_tax_alert_logs (
    id             bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    school_id      bigint      NOT NULL REFERENCES institutions_institution(id) ON DELETE CASCADE,
    run_id         bigint      NOT NULL REFERENCES payroll_runs(id),
    effective_due  date        NOT NULL,
    alert_date     date        NOT NULL,
    slot           text        NOT NULL CHECK (slot IN ('MORNING_0730', 'AFTERNOON_1600')),
    level          text        NOT NULL CHECK (level IN ('INFO_PREP', 'ACTION_DUE', 'URGENT_ESCALATION', 'P1_CRITICAL')),
    days_remaining integer     NOT NULL,
    amount_ugx     bigint      NOT NULL,
    recipients     bigint[]    NOT NULL,
    channels       text[]      NOT NULL,
    sent_at        timestamptz NOT NULL DEFAULT now(),
    UNIQUE (run_id, alert_date, slot)
);

-- +goose StatementBegin
CREATE FUNCTION school_tax_alert_kept() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF current_setting('maple.ledger_purge', true) = 'on' THEN
        RETURN OLD;
    END IF;
    RAISE EXCEPTION 'a school tax alert is kept as sent' USING ERRCODE = 'check_violation';
END $$;
-- +goose StatementEnd
CREATE TRIGGER school_tax_alert_logs_kept BEFORE UPDATE OR DELETE ON school_tax_alert_logs FOR EACH ROW EXECUTE FUNCTION school_tax_alert_kept();

-- +goose Down
DROP TRIGGER school_tax_alert_logs_kept ON school_tax_alert_logs;
DROP FUNCTION school_tax_alert_kept();
DROP TABLE school_tax_alert_logs;
