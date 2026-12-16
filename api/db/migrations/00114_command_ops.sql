-- +goose Up
-- Maple Command › System Operations: what the platform's monitoring last read (request latency, throughput and
-- errors, the database's connections and slowest queries, the job queues, the live rooms and their quality), the
-- incidents its admins move from investigating to resolved with who moved each, and the incident playbook. Maple's
-- own monitoring doesn't feed these yet: the readings are kept as evidence, with their time, so the page shows
-- what was last read and when.

CREATE TABLE command_ops_samples (
    metric text             NOT NULL CHECK (metric IN ('latency_p50', 'latency_p95', 'latency_p99', 'throughput', 'error_rate',
                                                       'conn_active', 'conn_idle', 'conn_waiting', 'quality_good', 'quality_fair', 'quality_poor')),
    at     timestamptz      NOT NULL,
    value  double precision NOT NULL CHECK (value >= 0),
    PRIMARY KEY (metric, at)
);

-- The latest reading of each figure the monitoring reports on its own (not a count of records).
CREATE TABLE command_ops_readings (
    measure text             PRIMARY KEY CHECK (measure IN ('pg_active', 'pg_max', 'pg_pool', 'pg_query_ms', 'pg_lag', 'jobs_pending', 'jobs_failed',
                                                            'jobs_avg_min', 'rtt_ms', 'loss', 'throughput', 'error_rate')),
    value   double precision NOT NULL CHECK (value >= 0),
    read_at timestamptz      NOT NULL
);

CREATE TABLE command_ops_queries (
    position integer          PRIMARY KEY,
    query    text             NOT NULL CHECK (length(query) BETWEEN 1 AND 200),
    avg_ms   double precision NOT NULL CHECK (avg_ms >= 0)
);

CREATE TABLE command_ops_queues (
    name     text    PRIMARY KEY CHECK (length(name) BETWEEN 1 AND 60),
    position integer NOT NULL,
    jobs     bigint  NOT NULL CHECK (jobs >= 0)
);

CREATE TABLE command_ops_rooms (
    room     text             PRIMARY KEY CHECK (length(room) BETWEEN 1 AND 60),
    position integer          NOT NULL,
    title    text             NOT NULL,
    teacher  text             NOT NULL,
    students integer          NOT NULL CHECK (students >= 0),
    region   text             NOT NULL,
    rtt_ms   integer          NOT NULL CHECK (rtt_ms >= 0),
    loss     double precision NOT NULL CHECK (loss >= 0)
);

CREATE TABLE command_ops_incidents (
    id         bigint      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    ref        text        NOT NULL UNIQUE,
    position   integer     NOT NULL,
    severity   text        NOT NULL CHECK (severity IN ('Critical', 'Warning', 'Info')),
    title      text        NOT NULL CHECK (length(title) BETWEEN 1 AND 200),
    service    text        NOT NULL,
    started_at timestamptz NOT NULL,
    status     text        NOT NULL CHECK (status IN ('Investigating', 'Monitoring', 'Resolved'))
);

CREATE TABLE command_ops_incident_steps (
    id          bigint      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    incident_id bigint      NOT NULL REFERENCES command_ops_incidents(id) ON DELETE CASCADE,
    from_status text        NOT NULL,
    to_status   text        NOT NULL,
    by_user     bigint      REFERENCES accounts_user(id) ON DELETE SET NULL,
    by_name     text        NOT NULL,
    at          timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX command_ops_incident_steps_incident ON command_ops_incident_steps (incident_id, id);

CREATE TABLE command_ops_playbook (
    position integer PRIMARY KEY,
    title    text    NOT NULL CHECK (length(title) BETWEEN 1 AND 120),
    body     text    NOT NULL DEFAULT '' CHECK (length(body) <= 4000)
);

-- +goose Down
DROP TABLE command_ops_playbook;
DROP TABLE command_ops_incident_steps;
DROP TABLE command_ops_incidents;
DROP TABLE command_ops_rooms;
DROP TABLE command_ops_queues;
DROP TABLE command_ops_queries;
DROP TABLE command_ops_readings;
DROP TABLE command_ops_samples;
