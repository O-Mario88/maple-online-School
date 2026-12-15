-- +goose Up
-- Maple Command › Executive Overview:
-- stores North-Star metrics, daily signup funnel series, retention cohorts, featured live
-- classes (with site_assets photo keys), regional user growth, monthly GMV trend and recent
-- platform activity. Aggregate headline counts live in maple_brought_forward (page = 'overview').

CREATE TABLE command_overview_north_star (
    id         BIGSERIAL PRIMARY KEY,
    label      TEXT NOT NULL UNIQUE,
    value      TEXT NOT NULL,
    delta      TEXT NOT NULL,
    from_label TEXT NOT NULL,
    icon       TEXT NOT NULL,
    tone       TEXT NOT NULL,
    sort_order INT NOT NULL DEFAULT 0
);

CREATE TABLE command_overview_signups_daily (
    day_order      INT PRIMARY KEY CHECK (day_order >= 1),
    visitors       INT NOT NULL,
    started        INT NOT NULL,
    completed      INT NOT NULL,
    conversion_pct DOUBLE PRECISION NOT NULL
);

CREATE TABLE command_overview_cohorts (
    id         BIGSERIAL PRIMARY KEY,
    cohort     TEXT NOT NULL UNIQUE,
    size       INT NOT NULL CHECK (size >= 0),
    d1         INT NOT NULL,
    d7         INT NOT NULL,
    d30        INT,
    sort_order INT NOT NULL DEFAULT 0
);

CREATE TABLE command_overview_live_classes (
    id         BIGSERIAL PRIMARY KEY,
    title      TEXT NOT NULL UNIQUE,
    teacher    TEXT NOT NULL,
    students   INT NOT NULL CHECK (students >= 0),
    progress   DOUBLE PRECISION NOT NULL CHECK (progress >= 0 AND progress <= 1),
    photo_key  TEXT NOT NULL,
    sort_order INT NOT NULL DEFAULT 0
);

CREATE TABLE command_overview_regions (
    id          BIGSERIAL PRIMARY KEY,
    country     TEXT NOT NULL UNIQUE,
    code        TEXT NOT NULL,
    users_count INT NOT NULL CHECK (users_count >= 0),
    growth      TEXT NOT NULL,
    sort_order  INT NOT NULL DEFAULT 0
);

CREATE TABLE command_overview_gmv_monthly (
    month_order INT PRIMARY KEY CHECK (month_order >= 1),
    label       TEXT NOT NULL,
    tuition_m   DOUBLE PRECISION NOT NULL,
    resources_m DOUBLE PRECISION NOT NULL,
    other_m     DOUBLE PRECISION NOT NULL
);

CREATE TABLE command_overview_activity (
    id         BIGSERIAL PRIMARY KEY,
    title      TEXT NOT NULL,
    body       TEXT NOT NULL,
    when_label TEXT NOT NULL,
    icon       TEXT NOT NULL,
    tone       TEXT NOT NULL,
    sort_order INT NOT NULL DEFAULT 0
);

-- +goose Down
DROP TABLE IF EXISTS command_overview_activity;
DROP TABLE IF EXISTS command_overview_gmv_monthly;
DROP TABLE IF EXISTS command_overview_regions;
DROP TABLE IF EXISTS command_overview_live_classes;
DROP TABLE IF EXISTS command_overview_cohorts;
DROP TABLE IF EXISTS command_overview_signups_daily;
DROP TABLE IF EXISTS command_overview_north_star;
