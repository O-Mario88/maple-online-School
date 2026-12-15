-- +goose Up
-- School Admin › Settings: Tenant Roles, Permissions, Subscription, Profile, System & Immutable Audit Log.

CREATE TABLE IF NOT EXISTS school_settings_profile (
    institution_id                BIGINT PRIMARY KEY REFERENCES institutions_institution(id) ON DELETE CASCADE,
    school_name                   TEXT NOT NULL DEFAULT 'Kampala Hill School',
    curriculum_label              TEXT NOT NULL DEFAULT 'UNEB (Uganda National Curriculum)',
    address                       TEXT NOT NULL DEFAULT 'Plot 12, Kampala Road, Kampala',
    time_zone                     TEXT NOT NULL DEFAULT 'East Africa Time (UTC+3)',
    languages                     TEXT NOT NULL DEFAULT 'English, Luganda',
    data_retention                TEXT NOT NULL DEFAULT '7 years (Uganda Data Protection Act)',
    plan_name                     TEXT NOT NULL DEFAULT 'Maple Growth',
    plan_until                    TEXT NOT NULL DEFAULT 'Renews Dec 10, 2026',
    plan_price                    TEXT NOT NULL DEFAULT 'UGX 3,500,000 / term',
    plan_students                 INT NOT NULL DEFAULT 486,
    plan_limit                    INT NOT NULL DEFAULT 700,
    plan_features_json            JSONB NOT NULL DEFAULT '[]'::jsonb,
    billing_next_date             TEXT NOT NULL DEFAULT 'Dec 10, 2026',
    billing_amount                TEXT NOT NULL DEFAULT 'UGX 3,500,000',
    payment_method                TEXT NOT NULL DEFAULT 'MTN Mobile Money (****3456)',
    extra_users_brought_forward   INT NOT NULL DEFAULT 18,
    extra_pending_brought_forward INT NOT NULL DEFAULT 3,
    updated_at                    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS school_staff_directory (
    id             BIGSERIAL PRIMARY KEY,
    institution_id BIGINT NOT NULL REFERENCES institutions_institution(id) ON DELETE CASCADE,
    name           TEXT NOT NULL,
    email          TEXT NOT NULL,
    role_name      TEXT NOT NULL DEFAULT 'Teacher',
    status         TEXT NOT NULL DEFAULT 'Active' CHECK (status IN ('Active', 'Pending', 'Suspended')),
    last_active    TEXT NOT NULL DEFAULT 'Invited today',
    avatar_asset   TEXT NOT NULL DEFAULT '',
    sort_order     INT NOT NULL DEFAULT 0,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (institution_id, email)
);

CREATE INDEX IF NOT EXISTS school_staff_directory_inst_idx
    ON school_staff_directory (institution_id, sort_order, id);

CREATE TABLE IF NOT EXISTS school_role_permissions (
    id             BIGSERIAL PRIMARY KEY,
    institution_id BIGINT NOT NULL REFERENCES institutions_institution(id) ON DELETE CASCADE,
    role_name      TEXT NOT NULL,
    area           TEXT NOT NULL,
    label          TEXT NOT NULL,
    allowed        BOOLEAN NOT NULL DEFAULT FALSE,
    sort_order     INT NOT NULL DEFAULT 0,
    updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (institution_id, role_name, area, label)
);

CREATE INDEX IF NOT EXISTS school_role_permissions_inst_idx
    ON school_role_permissions (institution_id, role_name, area, sort_order, id);

CREATE TABLE IF NOT EXISTS school_audit_log (
    id             BIGSERIAL PRIMARY KEY,
    institution_id BIGINT NOT NULL REFERENCES institutions_institution(id) ON DELETE CASCADE,
    when_label     TEXT NOT NULL,
    actor_name     TEXT NOT NULL,
    action         TEXT NOT NULL,
    detail         TEXT NOT NULL,
    ip_address     TEXT NOT NULL DEFAULT '127.0.0.1',
    created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS school_audit_log_inst_idx
    ON school_audit_log (institution_id, id DESC);

-- +goose Down
DROP TABLE IF EXISTS school_audit_log;
DROP TABLE IF EXISTS school_role_permissions;
DROP TABLE IF EXISTS school_staff_directory;
DROP TABLE IF EXISTS school_settings_profile;
