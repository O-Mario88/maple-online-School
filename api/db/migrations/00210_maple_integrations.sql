-- +goose Up
-- Maple Command › Finance › Financial Integrations (Dec 2026). Maple's corporate books connect banks, payment
-- gateways and accounting exports; schools upload statements instead (Option C, hybrid accounting). A connection's
-- credential is kept encrypted (AES-256-GCM, the API's integrations key) with only its masked hint readable. Provider
-- deliveries are counted a day at a time by source, event and outcome, for the webhook health and today's imports; a
-- failed delivery becomes an exception someone reviews, retries and resolves. Syncs and every change are logged.

CREATE SEQUENCE maple_integration_number START 1;
CREATE SEQUENCE maple_integration_exception_number START 1;

CREATE TABLE maple_integrations (
    id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    code          text        NOT NULL UNIQUE DEFAULT 'INT-' || lpad(nextval('maple_integration_number')::text, 2, '0'),
    name          text        NOT NULL UNIQUE CHECK (length(name) BETWEEN 1 AND 60),
    kind          text        NOT NULL CHECK (kind IN ('Bank Feed', 'Payment Gateway', 'Accounting Export', 'Webhook')),
    status        text        NOT NULL DEFAULT 'Connected' CHECK (status IN ('Connected', 'Paused', 'Error')),
    secret_cipher bytea,
    secret_hint   text        NOT NULL CHECK (length(secret_hint) <= 60),
    last_rotated  date        NOT NULL,
    last_sync_at  timestamptz,
    created_by    bigint      REFERENCES accounts_user(id) ON DELETE SET NULL,
    created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE maple_integration_traffic (
    day        date   NOT NULL,
    source     text   NOT NULL CHECK (length(source) BETWEEN 1 AND 60),
    event      text   NOT NULL CHECK (length(event) BETWEEN 1 AND 60),
    outcome    text   NOT NULL CHECK (outcome IN ('ok', 'warning', 'failed')),
    deliveries bigint NOT NULL CHECK (deliveries >= 0),
    total_ms   bigint NOT NULL CHECK (total_ms >= 0),
    PRIMARY KEY (day, source, event, outcome)
);

CREATE TABLE maple_integration_exceptions (
    id        bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    code      text        NOT NULL UNIQUE DEFAULT 'EX-' || lpad(nextval('maple_integration_exception_number')::text, 3, '0'),
    raised_at timestamptz NOT NULL DEFAULT now(),
    source    text        NOT NULL CHECK (length(source) BETWEEN 1 AND 60),
    issue     text        NOT NULL CHECK (length(issue) BETWEEN 1 AND 200),
    status    text        NOT NULL DEFAULT 'Open' CHECK (status IN ('Open', 'In Progress', 'Retrying', 'Resolved')),
    attempts  int         NOT NULL DEFAULT 1 CHECK (attempts >= 1),
    log       text[]      NOT NULL DEFAULT '{}'
);

CREATE TABLE maple_integration_syncs (
    id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    at          timestamptz NOT NULL DEFAULT now(),
    integration text        NOT NULL CHECK (length(integration) BETWEEN 1 AND 60),
    activity    text        NOT NULL CHECK (length(activity) BETWEEN 1 AND 120),
    records     bigint      CHECK (records >= 0)
);

CREATE TABLE maple_integration_audit (
    id   bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    at   timestamptz NOT NULL DEFAULT now(),
    by   bigint      REFERENCES accounts_user(id) ON DELETE SET NULL,
    line text        NOT NULL CHECK (length(line) BETWEEN 1 AND 300)
);

CREATE TABLE maple_integration_settings (
    key   text PRIMARY KEY,
    value text NOT NULL
);

-- +goose Down
DROP TABLE maple_integration_settings;
DROP TABLE maple_integration_audit;
DROP TABLE maple_integration_syncs;
DROP TABLE maple_integration_exceptions;
DROP TABLE maple_integration_traffic;
DROP TABLE maple_integrations;
DROP SEQUENCE maple_integration_exception_number;
DROP SEQUENCE maple_integration_number;
