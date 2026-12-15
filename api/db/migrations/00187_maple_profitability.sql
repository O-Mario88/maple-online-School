-- +goose Up
-- Maple Command › Finance › Unit Economics & Profitability:
-- stores segment allocation weights (by region, curriculum, subscription plan and channel),
-- direct delivery cost splits tied to Corporate General Ledger accounts, subject-level revenue
-- and direct cost ratios, and monthly revenue/direct cost trend points. Learner counts and churn
-- live in maple_brought_forward under page = 'profitability'.

CREATE TABLE maple_profitability_dimensions (
    id              BIGSERIAL PRIMARY KEY,
    dimension       TEXT NOT NULL CHECK (dimension IN ('By Region', 'By Curriculum', 'By Subscription Plan', 'By Channel')),
    name            TEXT NOT NULL,
    revenue_weight  DOUBLE PRECISION NOT NULL CHECK (revenue_weight >= 0),
    direct_weight   DOUBLE PRECISION NOT NULL CHECK (direct_weight >= 0),
    learners_weight DOUBLE PRECISION NOT NULL CHECK (learners_weight >= 0),
    sort_order      INT NOT NULL DEFAULT 0,
    UNIQUE (dimension, name)
);

CREATE TABLE maple_profitability_cost_splits (
    id           BIGSERIAL PRIMARY KEY,
    account_code TEXT NOT NULL,
    name         TEXT NOT NULL,
    amount       BIGINT NOT NULL CHECK (amount >= 0),
    icon         TEXT NOT NULL,
    sort_order   INT NOT NULL DEFAULT 0,
    UNIQUE (account_code, name)
);

CREATE TABLE maple_profitability_courses (
    id           BIGSERIAL PRIMARY KEY,
    name         TEXT NOT NULL UNIQUE,
    learners     INT NOT NULL CHECK (learners >= 0),
    revenue      BIGINT NOT NULL CHECK (revenue >= 0),
    direct_ratio DOUBLE PRECISION NOT NULL CHECK (direct_ratio >= 0 AND direct_ratio <= 1),
    sort_order   INT NOT NULL DEFAULT 0
);

CREATE TABLE maple_profitability_trend (
    id               BIGSERIAL PRIMARY KEY,
    month_order      INT NOT NULL UNIQUE,
    label            TEXT NOT NULL,
    revenue_millions DOUBLE PRECISION NOT NULL,
    direct_millions  DOUBLE PRECISION NOT NULL
);

-- +goose Down
DROP TABLE IF EXISTS maple_profitability_trend;
DROP TABLE IF EXISTS maple_profitability_courses;
DROP TABLE IF EXISTS maple_profitability_cost_splits;
DROP TABLE IF EXISTS maple_profitability_dimensions;
