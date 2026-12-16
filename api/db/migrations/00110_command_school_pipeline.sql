-- +goose Up
-- Maple Command's Institutions & School Onboarding Pipeline. Every school Maple is talking to sits at one stage, from
-- registered (teachers there use Maple) through qualified (three or more active teachers: a bottom-up opportunity),
-- negotiation, a signed contract and onboarding, to an active tenant. A school's owner is the Maple staff member who
-- looks after it. Each move to a new stage is kept, so this quarter's funnel counts what actually happened. Active
-- tenants take seats from the tenant quota. A school that is already a tenant (institutions_institution) and has no
-- row here still shows on the page as an active tenant.

CREATE TABLE command_school_pipeline (
    id               bigint      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    reference        text        NOT NULL UNIQUE CHECK (reference ~ '^sc-[0-9]+$'),
    institution_id   bigint      UNIQUE REFERENCES institutions_institution(id) ON DELETE SET NULL,
    name             text        NOT NULL CHECK (length(name) BETWEEN 1 AND 255),
    city             text        NOT NULL DEFAULT '' CHECK (length(city) <= 120),
    country_code     text        NOT NULL CHECK (country_code ~ '^[A-Z]{2}$'),
    contact_email    text        NOT NULL DEFAULT '' CHECK (length(contact_email) <= 254),
    teachers         integer     NOT NULL DEFAULT 0 CHECK (teachers >= 0),
    students         integer     NOT NULL DEFAULT 0 CHECK (students >= 0),
    stage            text        NOT NULL DEFAULT 'Registered'
                     CHECK (stage IN ('Registered', 'Qualified', 'In Negotiation', 'Contract Signed', 'Onboarding', 'Active Tenant')),
    plan             text        NOT NULL DEFAULT '' CHECK (plan IN ('', 'Standard', 'Pro Plan', 'Enterprise')),
    renewal_on       date,
    owner_id         bigint      REFERENCES accounts_user(id) ON DELETE SET NULL,
    colour           text        NOT NULL CHECK (colour ~ '^#[0-9A-Fa-f]{6}$'),
    last_activity_at timestamptz NOT NULL DEFAULT now(),
    created_at       timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX command_school_pipeline_recent ON command_school_pipeline (last_activity_at DESC, id DESC);

CREATE TABLE command_school_stage_events (
    id          bigint      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    pipeline_id bigint      NOT NULL REFERENCES command_school_pipeline(id) ON DELETE CASCADE,
    stage       text        NOT NULL
                CHECK (stage IN ('Registered', 'Qualified', 'In Negotiation', 'Contract Signed', 'Onboarding', 'Active Tenant')),
    by_user_id  bigint      REFERENCES accounts_user(id) ON DELETE SET NULL,
    at          timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX command_school_stage_events_at ON command_school_stage_events (at);

-- One row: how many schools Maple can host as active tenants.
CREATE TABLE command_tenant_quota (
    only_row   boolean     PRIMARY KEY DEFAULT true CHECK (only_row),
    seats      integer     NOT NULL CHECK (seats > 0),
    updated_at timestamptz NOT NULL DEFAULT now()
);

-- +goose Down
DROP TABLE IF EXISTS command_tenant_quota;
DROP TABLE IF EXISTS command_school_stage_events;
DROP TABLE IF EXISTS command_school_pipeline;
