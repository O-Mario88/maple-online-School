-- +goose Up
-- A school's financial periods: a month, a term, a quarter or its financial year, set by its finance staff and
-- independent of the academic calendar. Once a period has ended and is closed, nothing can be posted on a day inside
-- it: the database refuses any journal dated there, whichever module writes it. Only the head teacher reopens a
-- period, with a reason; every close and reopen is kept in fin_period_log.
CREATE TABLE fin_periods (
    id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    school_id  bigint      NOT NULL REFERENCES institutions_institution(id),
    name       text        NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 80),
    starts_on  date        NOT NULL,
    ends_on    date        NOT NULL,
    created_by bigint      REFERENCES accounts_user(id),
    created_at timestamptz NOT NULL DEFAULT now(),
    closed_at  timestamptz,
    closed_by  bigint      REFERENCES accounts_user(id),
    CHECK (ends_on >= starts_on),
    UNIQUE (school_id, name)
);
CREATE INDEX fin_periods_closed ON fin_periods (school_id, starts_on, ends_on) WHERE closed_at IS NOT NULL;

CREATE TABLE fin_period_log (
    id        bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    period_id bigint      NOT NULL REFERENCES fin_periods(id),
    action    text        NOT NULL CHECK (action IN ('closed', 'reopened')),
    reason    text        NOT NULL DEFAULT '' CHECK (length(reason) <= 300),
    acted_by  bigint      REFERENCES accounts_user(id),
    acted_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX fin_period_log_period ON fin_period_log (period_id, acted_at DESC);

-- +goose StatementBegin
-- The day a journal belongs to is Kampala's day at its time.
CREATE FUNCTION fin_period_open() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM fin_periods
        WHERE school_id = NEW.school_id AND closed_at IS NOT NULL
          AND (NEW.created_at AT TIME ZONE 'Africa/Kampala')::date BETWEEN starts_on AND ends_on
    ) THEN
        RAISE EXCEPTION 'period_closed' USING ERRCODE = 'P0001', DETAIL = 'The financial period for this day is closed.';
    END IF;
    RETURN NEW;
END;
$$;
-- +goose StatementEnd

CREATE TRIGGER fin_journals_period_open BEFORE INSERT ON fin_journals
    FOR EACH ROW EXECUTE FUNCTION fin_period_open();

-- +goose Down
DROP TRIGGER fin_journals_period_open ON fin_journals;
DROP FUNCTION fin_period_open();
DROP TABLE fin_period_log;
DROP TABLE fin_periods;
