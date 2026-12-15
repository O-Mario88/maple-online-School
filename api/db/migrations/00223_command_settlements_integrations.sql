-- +goose Up
-- Maple Command › Finance › Settlement Reconciliation & Financial Integrations tables.

CREATE TABLE IF NOT EXISTS maple_settlement_config (
    id                  INT PRIMARY KEY CHECK (id = 1),
    expected_total      BIGINT NOT NULL DEFAULT 0,
    deposits_total      BIGINT NOT NULL DEFAULT 0,
    reconciled_total    BIGINT NOT NULL DEFAULT 0,
    unreconciled_total  BIGINT NOT NULL DEFAULT 0,
    provider_fees_total BIGINT NOT NULL DEFAULT 0,
    refunds_total       BIGINT NOT NULL DEFAULT 0,
    batches_total       INT NOT NULL DEFAULT 0,
    exceptions_total    INT NOT NULL DEFAULT 0,
    auto_matched        INT NOT NULL DEFAULT 0,
    matched_pct         DOUBLE PRECISION NOT NULL DEFAULT 0,
    recon_parts         JSONB NOT NULL DEFAULT '[]'::jsonb,
    bank_accounts       JSONB NOT NULL DEFAULT '[]'::jsonb,
    last_synced_at      TIMESTAMPTZ NULL,
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS maple_settlement_batches (
    batch_id        TEXT PRIMARY KEY,
    sort_order      INT NOT NULL DEFAULT 0,
    provider        TEXT NOT NULL,
    period          TEXT NOT NULL,
    transactions    INT NOT NULL DEFAULT 0,
    gross           BIGINT NOT NULL DEFAULT 0,
    fees            BIGINT NOT NULL DEFAULT 0,
    refunds         BIGINT NOT NULL DEFAULT 0,
    deposit         BIGINT NULL,
    resolved        BOOLEAN NOT NULL DEFAULT false,
    resolution_note TEXT NOT NULL DEFAULT '',
    escalated       BOOLEAN NOT NULL DEFAULT false,
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS maple_settlement_batches_order_idx
    ON maple_settlement_batches (sort_order, batch_id);

CREATE TABLE IF NOT EXISTS maple_settlement_flow (
    sort_order   INT PRIMARY KEY,
    label        TEXT NOT NULL,
    expected_m   DOUBLE PRECISION NOT NULL DEFAULT 0,
    deposit_m    DOUBLE PRECISION NOT NULL DEFAULT 0,
    reconciled_m DOUBLE PRECISION NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS maple_settlement_differences (
    id         BIGSERIAL PRIMARY KEY,
    sort_order INT NOT NULL DEFAULT 0,
    label      TEXT NOT NULL,
    amount     BIGINT NOT NULL DEFAULT 0,
    icon       TEXT NOT NULL DEFAULT 'building'
);

CREATE TABLE IF NOT EXISTS maple_settlement_breakdown (
    sort_order INT PRIMARY KEY,
    label      TEXT NOT NULL,
    pct        DOUBLE PRECISION NOT NULL DEFAULT 0,
    color      TEXT NOT NULL DEFAULT '#1E6BFF'
);

CREATE TABLE IF NOT EXISTS maple_settlement_provider_counts (
    sort_order  INT PRIMARY KEY,
    label       TEXT NOT NULL,
    batch_count INT NOT NULL DEFAULT 0,
    color       TEXT NOT NULL DEFAULT '#1E6BFF'
);

CREATE TABLE IF NOT EXISTS maple_settlement_activity (
    id         BIGSERIAL PRIMARY KEY,
    entry      TEXT NOT NULL,
    actor_name TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS maple_integration_config (
    id                   INT PRIMARY KEY CHECK (id = 1),
    synced_ytd           BIGINT NOT NULL DEFAULT 0,
    banks_count          INT NOT NULL DEFAULT 0,
    gateways_count       INT NOT NULL DEFAULT 0,
    exports_count        INT NOT NULL DEFAULT 0,
    webhooks_count       INT NOT NULL DEFAULT 0,
    exceptions_total     INT NOT NULL DEFAULT 0,
    imports_ok           INT NOT NULL DEFAULT 0,
    imports_warnings     INT NOT NULL DEFAULT 0,
    imports_failed       INT NOT NULL DEFAULT 0,
    sync_schedule        TEXT NOT NULL DEFAULT '15 minutes',
    last_health_check_at TIMESTAMPTZ NULL,
    updated_at           TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS maple_integrations (
    ref_id           TEXT PRIMARY KEY,
    sort_order       INT NOT NULL DEFAULT 0,
    name             TEXT NOT NULL,
    integration_type TEXT NOT NULL,
    badge            TEXT NOT NULL,
    color            TEXT NOT NULL DEFAULT '#1E6BFF',
    status           TEXT NOT NULL DEFAULT 'Connected',
    last_sync        TEXT NOT NULL DEFAULT 'Never',
    today_count      INT NOT NULL DEFAULT 0,
    secret_masked    TEXT NOT NULL DEFAULT '••••••••0000',
    last_rotated     TEXT NOT NULL DEFAULT '2026-10-01',
    updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS maple_integrations_order_idx
    ON maple_integrations (sort_order, ref_id);

CREATE TABLE IF NOT EXISTS maple_integration_webhooks (
    sort_order   INT PRIMARY KEY,
    name         TEXT NOT NULL,
    healthy      BOOLEAN NOT NULL DEFAULT true,
    response_ms  INT NOT NULL DEFAULT 200,
    success_rate DOUBLE PRECISION NOT NULL DEFAULT 0.999
);

CREATE TABLE IF NOT EXISTS maple_integration_exceptions (
    ref_id      TEXT PRIMARY KEY,
    sort_order  INT NOT NULL DEFAULT 0,
    raised_at   TEXT NOT NULL,
    source      TEXT NOT NULL,
    issue       TEXT NOT NULL,
    status      TEXT NOT NULL DEFAULT 'Open',
    attempts    INT NOT NULL DEFAULT 1,
    log_entries JSONB NOT NULL DEFAULT '[]'::jsonb,
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS maple_integration_exceptions_order_idx
    ON maple_integration_exceptions (sort_order, ref_id);

CREATE TABLE IF NOT EXISTS maple_integration_sync_log (
    id               BIGSERIAL PRIMARY KEY,
    sort_order       INT NOT NULL DEFAULT 0,
    at_label         TEXT NOT NULL,
    integration_name TEXT NOT NULL,
    activity         TEXT NOT NULL,
    records          INT NULL,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS maple_integration_seen_refs (
    provider_ref TEXT PRIMARY KEY,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS maple_integration_audit (
    id         BIGSERIAL PRIMARY KEY,
    entry      TEXT NOT NULL,
    actor_name TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- +goose Down
DROP TABLE IF EXISTS maple_integration_audit;
DROP TABLE IF EXISTS maple_integration_seen_refs;
DROP TABLE IF EXISTS maple_integration_sync_log;
DROP TABLE IF EXISTS maple_integration_exceptions;
DROP TABLE IF EXISTS maple_integration_webhooks;
DROP TABLE IF EXISTS maple_integrations;
DROP TABLE IF EXISTS maple_integration_config;
DROP TABLE IF EXISTS maple_settlement_activity;
DROP TABLE IF EXISTS maple_settlement_provider_counts;
DROP TABLE IF EXISTS maple_settlement_breakdown;
DROP TABLE IF EXISTS maple_settlement_differences;
DROP TABLE IF EXISTS maple_settlement_flow;
DROP TABLE IF EXISTS maple_settlement_batches;
DROP TABLE IF EXISTS maple_settlement_config;
