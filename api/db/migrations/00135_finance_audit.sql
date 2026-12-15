-- +goose Up
-- The finance audit trail (spec part O §64): who did what to a school's books, when, and what it was before and
-- after. Rows are never changed or deleted (the ledger's own fin_immutable rule; only a test purge may delete).
CREATE TABLE fin_audit (
    id        bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    -- Plain ids, not foreign keys: the trail outlives what it describes.
    school_id bigint      NOT NULL,
    actor     bigint,
    action    text        NOT NULL CHECK (action ~ '^[a-z_]{3,40}$'),
    object    text        NOT NULL DEFAULT '' CHECK (length(object) <= 40),
    object_id bigint,
    reference text        NOT NULL DEFAULT '' CHECK (length(reference) <= 80),
    before    jsonb,
    after     jsonb,
    at        timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX fin_audit_school ON fin_audit (school_id, at DESC, id DESC);

CREATE TRIGGER fin_audit_immutable BEFORE UPDATE OR DELETE ON fin_audit
    FOR EACH ROW EXECUTE FUNCTION fin_immutable();

-- +goose Down
DROP TABLE fin_audit;
