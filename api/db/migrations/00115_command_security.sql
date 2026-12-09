-- +goose Up
-- Maple Command › Security: the privileged and security events its audit log keeps, the privacy (data subject)
-- requests, the support tickets and their escalations, the cross-tenant alerts its admins contain and resolve with
-- who moved each and why, the row-level security audit of the tenant tables with every run, and the failed sign-ins
-- by hour. Maple's sign-in doesn't record failed attempts and nothing reads the database's policies yet: the audit's
-- tables and the failed sign-ins are kept as evidence, with their time, so the page shows what was last read.

CREATE TABLE command_security_events (
    id        bigserial   PRIMARY KEY,
    ref       text        NOT NULL UNIQUE CHECK (length(ref) BETWEEN 1 AND 60),
    at        timestamptz NOT NULL,
    actor     text        NOT NULL CHECK (length(actor) BETWEEN 1 AND 120),
    email     text        NOT NULL DEFAULT '' CHECK (length(email) <= 254),
    photo_key text        NOT NULL DEFAULT '',
    role      text        NOT NULL DEFAULT '' CHECK (length(role) <= 60),
    tenant    text        NOT NULL DEFAULT '' CHECK (length(tenant) <= 120),
    kind      text        NOT NULL CHECK (length(kind) BETWEEN 1 AND 60),
    action    text        NOT NULL CHECK (length(action) BETWEEN 1 AND 200),
    resource  text        NOT NULL DEFAULT '' CHECK (length(resource) <= 200),
    ip        text        NOT NULL DEFAULT '' CHECK (length(ip) <= 60),
    severity  text        NOT NULL CHECK (severity IN ('Critical', 'High', 'Medium', 'Low', 'Info'))
);
CREATE INDEX command_security_events_at ON command_security_events (at DESC);

CREATE TABLE command_privacy_requests (
    id                bigserial   PRIMARY KEY,
    ref               text        NOT NULL UNIQUE CHECK (length(ref) BETWEEN 1 AND 60),
    position          integer     NOT NULL,
    name              text        NOT NULL CHECK (length(name) BETWEEN 1 AND 120),
    email             text        NOT NULL DEFAULT '' CHECK (length(email) <= 254),
    photo_key         text        NOT NULL DEFAULT '',
    kind              text        NOT NULL CHECK (kind IN ('Export', 'Deletion', 'Access', 'Correction')),
    subject           text        NOT NULL CHECK (length(subject) BETWEEN 1 AND 200),
    reason            text        NOT NULL DEFAULT '' CHECK (length(reason) <= 200),
    tenant            text        NOT NULL DEFAULT '' CHECK (length(tenant) <= 120),
    submitted_at      timestamptz NOT NULL,
    due               date        NOT NULL,
    status            text        NOT NULL CHECK (status IN ('Pending', 'Processing', 'Under Review', 'Completed', 'Rejected')),
    minor             boolean     NOT NULL DEFAULT false,
    identity_verified boolean     NOT NULL DEFAULT false,
    guardian_verified boolean     NOT NULL DEFAULT false,
    scope             text[]      NOT NULL DEFAULT '{}',
    requested_by      text        NOT NULL DEFAULT '' CHECK (length(requested_by) <= 160),
    flag              text        NOT NULL DEFAULT '' CHECK (length(flag) <= 2),
    country           text        NOT NULL DEFAULT '' CHECK (length(country) <= 60),
    ip                text        NOT NULL DEFAULT '' CHECK (length(ip) <= 80),
    reference         text        NOT NULL DEFAULT '' CHECK (length(reference) <= 60),
    notes             text        NOT NULL DEFAULT '' CHECK (length(notes) <= 2000)
);

CREATE TABLE command_support_tickets (
    id              bigserial   PRIMARY KEY,
    ref             text        NOT NULL UNIQUE CHECK (length(ref) BETWEEN 1 AND 60),
    position        integer     NOT NULL,
    subject         text        NOT NULL CHECK (length(subject) BETWEEN 1 AND 200),
    category        text        NOT NULL CHECK (length(category) BETWEEN 1 AND 60),
    requester       text        NOT NULL CHECK (length(requester) BETWEEN 1 AND 120),
    email           text        NOT NULL DEFAULT '' CHECK (length(email) <= 254),
    photo_key       text        NOT NULL DEFAULT '',
    tenant          text        NOT NULL DEFAULT '' CHECK (length(tenant) <= 120),
    priority        text        NOT NULL CHECK (priority IN ('High', 'Medium', 'Low')),
    status          text        NOT NULL CHECK (status IN ('Open', 'In Progress', 'Under Review', 'Awaiting Customer', 'Escalated', 'Resolved')),
    created_at      timestamptz NOT NULL,
    sla_hours       integer     NOT NULL CHECK (sla_hours > 0),
    assignee        text        NOT NULL DEFAULT '' CHECK (length(assignee) <= 120),
    assignee_photo  text        NOT NULL DEFAULT '',
    level           text        NOT NULL DEFAULT '' CHECK (length(level) <= 60),
    description     text        NOT NULL DEFAULT '' CHECK (length(description) <= 4000),
    room            text        NOT NULL DEFAULT '' CHECK (length(room) <= 200)
);

CREATE TABLE command_security_alerts (
    id         bigserial   PRIMARY KEY,
    ref        text        NOT NULL UNIQUE CHECK (length(ref) BETWEEN 1 AND 60),
    title      text        NOT NULL CHECK (length(title) BETWEEN 1 AND 200),
    detail     text        NOT NULL DEFAULT '' CHECK (length(detail) <= 1000),
    tenants    text        NOT NULL DEFAULT '' CHECK (length(tenants) <= 200),
    -- The tenant table whose policy leaked, when the alert came from the row-level security audit.
    table_name text        NOT NULL DEFAULT '' CHECK (length(table_name) <= 63),
    raised_at  timestamptz NOT NULL,
    status     text        NOT NULL CHECK (status IN ('Open', 'Contained', 'Resolved')),
    severity   text        NOT NULL CHECK (severity IN ('Critical', 'High', 'Medium')),
    note       text        NOT NULL DEFAULT '' CHECK (length(note) <= 1000)
);

CREATE TABLE command_security_alert_steps (
    alert_id    bigint      NOT NULL REFERENCES command_security_alerts (id) ON DELETE CASCADE,
    from_status text        NOT NULL,
    to_status   text        NOT NULL,
    note        text        NOT NULL DEFAULT '' CHECK (length(note) <= 1000),
    by_user     bigint      REFERENCES accounts_user (id) ON DELETE SET NULL,
    by_name     text        NOT NULL DEFAULT '',
    at          timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX command_security_alert_steps_alert ON command_security_alert_steps (alert_id, at);

-- Each tenant table's row-level security policy as last read: whether it is enforced and how many of its rows another
-- tenant's session could see.
CREATE TABLE command_rls_policies (
    table_name        text    PRIMARY KEY CHECK (length(table_name) BETWEEN 1 AND 63),
    position          integer NOT NULL,
    enforced          boolean NOT NULL,
    cross_tenant_rows integer NOT NULL DEFAULT 0 CHECK (cross_tenant_rows >= 0)
);

-- Every run of the row-level security audit: the scheduled ones and those an admin started, with who.
CREATE TABLE command_rls_runs (
    id        bigserial   PRIMARY KEY,
    at        timestamptz NOT NULL DEFAULT now(),
    scheduled boolean     NOT NULL DEFAULT false,
    failed    integer     NOT NULL DEFAULT 0 CHECK (failed >= 0),
    by_user   bigint      REFERENCES accounts_user (id) ON DELETE SET NULL,
    by_name   text        NOT NULL DEFAULT ''
);

-- Failed sign-ins in each hour.
CREATE TABLE command_failed_logins (
    hour  timestamptz PRIMARY KEY,
    count integer     NOT NULL CHECK (count >= 0)
);

-- +goose Down
DROP TABLE command_failed_logins;
DROP TABLE command_rls_runs;
DROP TABLE command_rls_policies;
DROP TABLE command_security_alert_steps;
DROP TABLE command_security_alerts;
DROP TABLE command_support_tickets;
DROP TABLE command_privacy_requests;
DROP TABLE command_security_events;
