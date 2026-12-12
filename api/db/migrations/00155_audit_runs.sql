-- +goose Up
-- The audit engine's record (Edwin's audit spec, 12 Dec 2026, sections 3 and 5; phase 27b). Each run (the 06:00 EAT
-- continuous audit, later the month 6 and month 11 provisional audits and the final annual audit) notes the chain head
-- it checked; each problem it finds is an exception. An open P1 blocker freezes teacher payouts and keeps months from
-- closing until someone resolves it with a note. Exceptions never change except to record that resolution, once.

CREATE TABLE audit_runs (
    id               bigint      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    audit_tier       text        NOT NULL CHECK (audit_tier IN ('AUTO_DAILY', 'PROVISIONAL_M6', 'PROVISIONAL_M11', 'FINAL_ANNUAL')),
    -- Maple's year runs July to June (Edwin, 12 Dec 2026): FY2026-27.
    fiscal_year      text        NOT NULL CHECK (fiscal_year ~ '^FY[0-9]{4}-[0-9]{2}$'),
    day              date        NOT NULL,
    executed_at      timestamptz NOT NULL DEFAULT now(),
    status           text        NOT NULL CHECK (status IN ('PASSED', 'FAILED_P1_BLOCKER', 'PASSED_WITH_WARNINGS')),
    ledger_head_seq  bigint      NOT NULL CHECK (ledger_head_seq >= 0),
    ledger_head_hash text        NOT NULL CHECK (ledger_head_hash ~ '^[0-9a-f]{64}$'),
    pack_storage_uri text,
    pack_sha256      text        CHECK (pack_sha256 ~ '^[0-9a-f]{64}$'),
    UNIQUE (audit_tier, day)
);

CREATE TABLE audit_exceptions (
    id              bigint      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    audit_run_id    bigint      NOT NULL REFERENCES audit_runs(id) ON DELETE CASCADE,
    rule_code       text        NOT NULL CHECK (rule_code ~ '^[A-Z0-9_]{3,60}$'),
    severity        text        NOT NULL CHECK (severity IN ('P1_BLOCKER', 'P2_WARNING')),
    variance_ugx    bigint      NOT NULL DEFAULT 0,
    details_json    jsonb       NOT NULL DEFAULT '{}'::jsonb,
    raised_at       timestamptz NOT NULL DEFAULT now(),
    resolved_by     bigint      REFERENCES accounts_user(id),
    resolved_at     timestamptz,
    resolution_note text        CHECK (length(resolution_note) BETWEEN 3 AND 500),
    CHECK ((resolved_at IS NULL) = (resolved_by IS NULL) AND (resolved_at IS NULL) = (resolution_note IS NULL))
);
CREATE INDEX audit_exceptions_open ON audit_exceptions (severity, rule_code) WHERE resolved_at IS NULL;

-- +goose StatementBegin
CREATE FUNCTION audit_exception_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        IF current_setting('maple.ledger_purge', true) = 'on' THEN
            RETURN OLD;
        END IF;
        RAISE EXCEPTION 'audit exceptions are never deleted' USING ERRCODE = '42501';
    END IF;
    IF OLD.resolved_at IS NULL AND NEW.resolved_at IS NOT NULL
       AND (NEW.id, NEW.audit_run_id, NEW.rule_code, NEW.severity, NEW.variance_ugx, NEW.details_json, NEW.raised_at)
           IS NOT DISTINCT FROM (OLD.id, OLD.audit_run_id, OLD.rule_code, OLD.severity, OLD.variance_ugx, OLD.details_json, OLD.raised_at) THEN
        RETURN NEW;
    END IF;
    RAISE EXCEPTION 'an audit exception changes only to record its resolution, once' USING ERRCODE = '42501';
END;
$$;
-- +goose StatementEnd

CREATE TRIGGER audit_exceptions_guard BEFORE UPDATE OR DELETE ON audit_exceptions
    FOR EACH ROW EXECUTE FUNCTION audit_exception_guard();
-- Runs never change; only the test purge removes them.
CREATE TRIGGER audit_runs_immutable BEFORE UPDATE OR DELETE ON audit_runs
    FOR EACH ROW EXECUTE FUNCTION fin_immutable();

-- +goose Down
DROP TABLE audit_exceptions;
DROP FUNCTION audit_exception_guard();
DROP TABLE audit_runs;
