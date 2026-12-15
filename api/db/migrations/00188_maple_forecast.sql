-- +goose Up
-- Maple Command › Finance › Financial Forecasting & Treasury Planning:
-- stores the 12-month operating plan lines, monthly capex/financing outflows, editable treasury
-- assumptions and custom what-if scenario parameters, and auditable forecast run history.

CREATE TABLE maple_forecast_months (
    month_order INT PRIMARY KEY CHECK (month_order >= 1),
    label       TEXT NOT NULL,
    capex       BIGINT NOT NULL DEFAULT 0,
    financing   BIGINT NOT NULL DEFAULT 0
);

CREATE TABLE maple_forecast_lines (
    id         BIGSERIAL PRIMARY KEY,
    name       TEXT NOT NULL UNIQUE,
    kind       TEXT NOT NULL CHECK (kind IN ('revenue', 'variable', 'fixed')),
    sort_order INT NOT NULL DEFAULT 0
);

CREATE TABLE maple_forecast_line_values (
    line_id     BIGINT NOT NULL REFERENCES maple_forecast_lines(id) ON DELETE CASCADE,
    month_order INT NOT NULL REFERENCES maple_forecast_months(month_order) ON DELETE CASCADE,
    amount      BIGINT NOT NULL,
    PRIMARY KEY (line_id, month_order)
);

CREATE TABLE maple_forecast_settings (
    id                  INT PRIMARY KEY CHECK (id = 1),
    opening_cash        BIGINT NOT NULL,
    opening_label       TEXT NOT NULL,
    collected_in_month  DOUBLE PRECISION NOT NULL CHECK (collected_in_month >= 0.1 AND collected_in_month <= 1.0),
    last_revenue        BIGINT NOT NULL,
    runway_target       INT NOT NULL DEFAULT 12,
    reserve_months      INT NOT NULL DEFAULT 3,
    liquidity_target    DOUBLE PRECISION NOT NULL DEFAULT 1.5,
    last_year_revenue   BIGINT NOT NULL,
    last_year_expenses  BIGINT NOT NULL,
    custom_rev_factor   DOUBLE PRECISION NOT NULL DEFAULT 1.1,
    custom_fixed_factor DOUBLE PRECISION NOT NULL DEFAULT 0.95,
    custom_note         TEXT NOT NULL DEFAULT '+10% rev, −5% fixed',
    updated_by          TEXT NOT NULL DEFAULT '',
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE maple_forecast_runs (
    id                 BIGSERIAL PRIMARY KEY,
    run_no             TEXT NOT NULL UNIQUE,
    scenario_key       TEXT NOT NULL CHECK (scenario_key IN ('base', 'high', 'low', 'custom')),
    scenario_name      TEXT NOT NULL,
    revenue_factor     DOUBLE PRECISION NOT NULL,
    fixed_factor       DOUBLE PRECISION NOT NULL,
    collected_in_month DOUBLE PRECISION NOT NULL,
    revenue            BIGINT NOT NULL,
    expenses           BIGINT NOT NULL,
    surplus            BIGINT NOT NULL,
    closing_cash       BIGINT NOT NULL,
    runway_months      DOUBLE PRECISION NOT NULL,
    run_by             TEXT NOT NULL,
    by_user_id         BIGINT,
    run_at             TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_maple_forecast_runs_run_at ON maple_forecast_runs (run_at DESC, id DESC);

-- +goose Down
DROP TABLE IF EXISTS maple_forecast_runs;
DROP TABLE IF EXISTS maple_forecast_settings;
DROP TABLE IF EXISTS maple_forecast_line_values;
DROP TABLE IF EXISTS maple_forecast_lines;
DROP TABLE IF EXISTS maple_forecast_months;
