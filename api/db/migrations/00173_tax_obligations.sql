-- +goose Up
-- Tax compliance obligations (Edwin's tax alerts spec, 12 Dec 2026; phase 28a). Each statutory deadline is an
-- obligation owned by roles, not people; it is done only when the return is filed with its receipt, the tax is paid
-- in the ledger (or it is a nil return on a zero liability), the filed amount equals the ledger's liability, and a
-- second person has verified it. Deadlines on a weekend or public holiday count down to the business day before;
-- fixed-date holidays and Easter are computed, and the gazetted ones (Idd, election days) are kept here.
CREATE TABLE public_holidays (
    day        date        PRIMARY KEY,
    name       text        NOT NULL CHECK (length(name) BETWEEN 1 AND 120),
    added_by   bigint      REFERENCES accounts_user(id),
    added_at   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE compliance_role_members (
    id         bigint      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    role       text        NOT NULL CHECK (role IN ('ACCOUNTANT', 'TAX_OFFICER', 'FINANCE_MANAGER', 'CFO', 'CEO')),
    user_id    bigint      NOT NULL REFERENCES accounts_user(id),
    backup     boolean     NOT NULL DEFAULT false,
    active     boolean     NOT NULL DEFAULT true,
    added_by   bigint      NOT NULL REFERENCES accounts_user(id),
    added_at   timestamptz NOT NULL DEFAULT now(),
    ended_at   timestamptz,
    CHECK (active = (ended_at IS NULL))
);
CREATE UNIQUE INDEX compliance_role_members_once ON compliance_role_members (role, user_id) WHERE active;

CREATE TABLE tax_obligations (
    id                bigint      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    obligation_type   text        NOT NULL CHECK (obligation_type IN ('WHT_MONTHLY', 'PAYE_MONTHLY', 'NSSF_MONTHLY', 'VAT_MONTHLY',
                                      'CIT_PROVISIONAL_M6', 'CIT_PROVISIONAL_M12', 'CIT_FINAL_ANNUAL')),
    period            text        NOT NULL CHECK (period ~ '^([0-9]{4}-[0-9]{2}|FY[0-9]{4}-[0-9]{2})$'),
    statutory_due     date        NOT NULL,
    effective_due     date        NOT NULL CHECK (effective_due <= statutory_due),
    alert_start       date        NOT NULL CHECK (alert_start = effective_due - 30),
    roles             text[]      NOT NULL CHECK (cardinality(roles) BETWEEN 1 AND 3),
    liability_ugx     bigint      NOT NULL DEFAULT 0 CHECK (liability_ugx >= 0),
    filed_amount_ugx  bigint      CHECK (filed_amount_ugx >= 0),
    nil_return        boolean     NOT NULL DEFAULT false,
    filing_reference  text        NOT NULL DEFAULT '' CHECK (length(filing_reference) <= 60),
    receipt_uri       text        NOT NULL DEFAULT '',
    receipt_sha256    text        NOT NULL DEFAULT '' CHECK (receipt_sha256 = '' OR receipt_sha256 ~ '^[0-9a-f]{64}$'),
    filed_at          timestamptz,
    ura_prn           text        NOT NULL DEFAULT '' CHECK (length(ura_prn) <= 40),
    payment_entry_key text        REFERENCES journal_entries(idempotency_key),
    amount_paid_ugx   bigint      NOT NULL DEFAULT 0 CHECK (amount_paid_ugx >= 0),
    paid_at           date,
    completed_by      bigint      REFERENCES accounts_user(id),
    completed_at      timestamptz,
    verified_by       bigint      REFERENCES accounts_user(id),
    verified_at       timestamptz,
    status            text        NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'RETURN_FILED_UNPAID', 'PAID_UNFILED',
                                      'AWAITING_VERIFICATION', 'COMPLETED_VERIFIED')),
    UNIQUE (obligation_type, period),
    CHECK ((filed_at IS NULL) = (filing_reference = '')),
    CHECK ((verified_by IS NULL) = (verified_at IS NULL)),
    CHECK ((completed_by IS NULL) = (completed_at IS NULL)),
    -- Done means paid and filed, both, and checked by a second person.
    CONSTRAINT tax_obligations_verified CHECK (status <> 'COMPLETED_VERIFIED' OR (
        filing_reference <> '' AND receipt_sha256 <> '' AND receipt_uri <> '' AND filed_at IS NOT NULL
        AND filed_amount_ugx = liability_ugx
        AND ((nil_return AND liability_ugx = 0) OR (NOT nil_return AND ura_prn <> '' AND payment_entry_key IS NOT NULL
            AND amount_paid_ugx = liability_ugx AND paid_at IS NOT NULL))
        AND completed_by IS NOT NULL AND verified_by IS NOT NULL AND verified_by <> completed_by))
);
CREATE INDEX tax_obligations_open ON tax_obligations (alert_start, effective_due) WHERE status <> 'COMPLETED_VERIFIED';

-- +goose StatementBegin
CREATE FUNCTION tax_obligation_closed() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF OLD.status = 'COMPLETED_VERIFIED' AND NOT (TG_OP = 'DELETE' AND current_setting('maple.ledger_purge', true) = 'on') THEN
        RAISE EXCEPTION 'tax obligation % % is verified and closed', OLD.obligation_type, OLD.period USING ERRCODE = '42501';
    END IF;
    RETURN COALESCE(NEW, OLD);
END;
$$;
-- +goose StatementEnd
CREATE TRIGGER tax_obligations_closed BEFORE UPDATE OR DELETE ON tax_obligations FOR EACH ROW EXECUTE FUNCTION tax_obligation_closed();

CREATE TABLE tax_alert_logs (
    id              bigint      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    obligation_id   bigint      NOT NULL REFERENCES tax_obligations(id),
    alert_date      date        NOT NULL,
    slot            text        NOT NULL CHECK (slot IN ('MORNING_0730', 'AFTERNOON_1600')),
    level           text        NOT NULL CHECK (level IN ('INFO_PREP', 'ACTION_DUE', 'URGENT_ESCALATION', 'P1_CRITICAL')),
    days_remaining  integer     NOT NULL,
    reserve_gap_ugx bigint      NOT NULL DEFAULT 0,
    recipients      jsonb       NOT NULL,
    channels        text[]      NOT NULL,
    sent_at         timestamptz NOT NULL DEFAULT now(),
    UNIQUE (obligation_id, alert_date, slot)
);
-- Written once, never changed (fin_immutable, 00003).
CREATE TRIGGER tax_alert_logs_immutable BEFORE UPDATE OR DELETE ON tax_alert_logs FOR EACH ROW EXECUTE FUNCTION fin_immutable();

-- +goose Down
DROP TABLE tax_alert_logs;
DROP TRIGGER tax_obligations_closed ON tax_obligations;
DROP FUNCTION tax_obligation_closed();
DROP TABLE tax_obligations;
DROP TABLE compliance_role_members;
DROP TABLE public_holidays;
