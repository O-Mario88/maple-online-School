-- +goose Up
-- School admin › Settings: real permission switches (docs/school-settings-permissions.md, Edwin 14 Dec 2026).
--
-- A school turns a permission off for one of its positions; a row here is a switch that is off. Every switch starts
-- on, so a school without rows keeps Maple's own role checks exactly. The switches only take access away: the
-- positions a permission can ever reach (its ceiling) are fixed in internal/schoolperm.
CREATE TABLE school_role_permissions (
    school_id  bigint      NOT NULL REFERENCES institutions_institution(id) ON DELETE CASCADE,
    position   text        NOT NULL CHECK (position ~ '^[a-z_]{2,30}$'),
    permission text        NOT NULL CHECK (permission ~ '^[a-z_]+\.[a-z_]+$'),
    changed_by bigint      REFERENCES accounts_user(id) ON DELETE SET NULL,
    changed_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (school_id, position, permission)
);

-- The school's activity log: who did what, when and from where. Each entry is chained to the one before it at the
-- same school (entry_hash = sha256(prev_hash | seq | at | actor | kind | action | detail | ip)), so an entry changed
-- or removed around the lock below no longer matches the chain.
CREATE TABLE school_activity (
    id         bigint      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    school_id  bigint      NOT NULL REFERENCES institutions_institution(id) ON DELETE CASCADE,
    seq        bigint      NOT NULL CHECK (seq > 0),
    at         timestamptz NOT NULL DEFAULT now(),
    user_id    bigint      REFERENCES accounts_user(id) ON DELETE SET NULL,
    actor      text        NOT NULL CHECK (length(actor) BETWEEN 1 AND 120),
    kind       text        NOT NULL CHECK (kind IN ('records', 'payments', 'logins', 'settings')),
    action     text        NOT NULL CHECK (length(action) BETWEEN 1 AND 120),
    detail     text        NOT NULL DEFAULT '' CHECK (length(detail) <= 200),
    ip         text        NOT NULL DEFAULT '' CHECK (length(ip) <= 45),
    prev_hash  text        NOT NULL CHECK (prev_hash ~ '^[0-9a-f]{64}$'),
    entry_hash text        NOT NULL CHECK (entry_hash ~ '^[0-9a-f]{64}$'),
    UNIQUE (school_id, seq)
);
CREATE INDEX school_activity_recent ON school_activity (school_id, at DESC);

-- +goose StatementBegin
CREATE FUNCTION school_activity_hash(prev text, seq bigint, at timestamptz, actor text, kind text, action text,
                                     detail text, ip text) RETURNS text LANGUAGE sql IMMUTABLE AS $$
    SELECT encode(sha256(convert_to(prev || '|' || seq || '|' ||
        to_char(at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') || '|' || actor || '|' || kind || '|' ||
        action || '|' || detail || '|' || ip, 'UTF8')), 'hex')
$$;
-- +goose StatementEnd

-- Entries are written once. They go only with their school, or lose their person when the account is deleted (the
-- actor's name stays, and is what the chain covers); both arrive through the foreign keys' own triggers.
-- +goose StatementBegin
CREATE FUNCTION school_activity_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF pg_trigger_depth() > 1 THEN
        RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
    END IF;
    RAISE EXCEPTION 'school activity entries are append-only' USING ERRCODE = '42501';
END;
$$;
-- +goose StatementEnd

CREATE TRIGGER school_activity_immutable BEFORE UPDATE OR DELETE ON school_activity
    FOR EACH ROW EXECUTE FUNCTION school_activity_append_only();

-- +goose Down
DROP TABLE school_activity;
DROP FUNCTION school_activity_append_only();
DROP FUNCTION school_activity_hash(text, bigint, timestamptz, text, text, text, text, text);
DROP TABLE school_role_permissions;
