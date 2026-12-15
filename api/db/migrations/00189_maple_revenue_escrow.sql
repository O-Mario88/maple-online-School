-- +goose Up
-- Maple Command › Platform Revenue, Escrow & Commission Ledger (Section 11B):
-- stores payment settlement batches for reconciliation, monthly revenue/escrow/BYOS breakdown
-- series, and payment method shares. Monthly summary & KPI deltas live in maple_brought_forward
-- under page = 'revenue'. Kept distinct from maple_settlement_batches.

CREATE TABLE maple_revenue_batches (
    id              BIGSERIAL PRIMARY KEY,
    batch_no        INT NOT NULL UNIQUE,
    batch_id        TEXT NOT NULL UNIQUE,
    provider        TEXT NOT NULL CHECK (provider IN ('Stripe', 'Flutterwave', 'Paystack', 'MTN MoMo', 'Airtel Money')),
    settlement_date TEXT NOT NULL,
    txns            INT NOT NULL CHECK (txns >= 0),
    gross           BIGINT NOT NULL,
    fees            BIGINT NOT NULL,
    escrow          BIGINT NOT NULL,
    maple           BIGINT NOT NULL,
    status          TEXT NOT NULL CHECK (status IN ('Settled', 'Settling', 'Mismatch')),
    reconciled_by   TEXT NOT NULL DEFAULT '',
    reconciled_at   TIMESTAMPTZ
);

CREATE INDEX idx_maple_revenue_batches_status ON maple_revenue_batches (status, batch_no ASC);

CREATE TABLE maple_revenue_monthly (
    month_order    INT PRIMARY KEY CHECK (month_order >= 1),
    label          TEXT NOT NULL,
    escrow_bn      DOUBLE PRECISION NOT NULL,
    maple_bn       DOUBLE PRECISION NOT NULL,
    fees_bn        DOUBLE PRECISION NOT NULL,
    byos_bn        DOUBLE PRECISION NOT NULL,
    market_bn      DOUBLE PRECISION NOT NULL,
    market_byos_bn DOUBLE PRECISION NOT NULL,
    commission_pct DOUBLE PRECISION NOT NULL
);

CREATE TABLE maple_revenue_methods (
    id         BIGSERIAL PRIMARY KEY,
    label      TEXT NOT NULL UNIQUE,
    pct        INT NOT NULL CHECK (pct >= 0 AND pct <= 100),
    color_key  TEXT NOT NULL,
    sort_order INT NOT NULL DEFAULT 0
);

-- +goose Down
DROP TABLE IF EXISTS maple_revenue_methods;
DROP TABLE IF EXISTS maple_revenue_monthly;
DROP TABLE IF EXISTS maple_revenue_batches;
