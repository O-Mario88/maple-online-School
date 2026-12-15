-- +goose Up
-- Shared & Public One-Off Pages: Checkout, Report Concern, and Live Classroom

CREATE TABLE IF NOT EXISTS shared_checkout_config (
    id                INT PRIMARY KEY DEFAULT 1,
    item_title        TEXT NOT NULL,
    seller_name       TEXT NOT NULL,
    price_ugx         BIGINT NOT NULL DEFAULT 0,
    wallet_default_ugx BIGINT NOT NULL DEFAULT 0,
    methods_json      JSONB NOT NULL DEFAULT '["MTN MoMo","Airtel Money","Card"]'::jsonb,
    guarantee_text    TEXT NOT NULL DEFAULT '',
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS shared_checkout_orders (
    id               BIGSERIAL PRIMARY KEY,
    user_id          BIGINT NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    receipt_ref      TEXT NOT NULL UNIQUE,
    item_title       TEXT NOT NULL,
    seller_name      TEXT NOT NULL DEFAULT '',
    price_ugx        BIGINT NOT NULL DEFAULT 0,
    wallet_applied_ugx BIGINT NOT NULL DEFAULT 0,
    due_ugx          BIGINT NOT NULL DEFAULT 0,
    payment_method   TEXT NOT NULL,
    phone_number     TEXT NOT NULL DEFAULT '',
    status           TEXT NOT NULL DEFAULT 'completed',
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS shared_concern_config (
    id            INT PRIMARY KEY DEFAULT 1,
    kinds_json    JSONB NOT NULL DEFAULT '[]'::jsonb,
    promise_text  TEXT NOT NULL DEFAULT '',
    helpline_text TEXT NOT NULL DEFAULT 'Call the Uganda child helpline on 116 (free).',
    updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS shared_concern_reports (
    id               BIGSERIAL PRIMARY KEY,
    reporter_user_id BIGINT NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    kind             TEXT NOT NULL,
    description      TEXT NOT NULL DEFAULT '',
    attach_screen    BOOLEAN NOT NULL DEFAULT true,
    screen_path      TEXT NOT NULL DEFAULT '',
    status           TEXT NOT NULL DEFAULT 'received',
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS shared_classroom_rooms (
    slug         TEXT PRIMARY KEY,
    payload_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS shared_classroom_chat (
    id          BIGSERIAL PRIMARY KEY,
    room_slug   TEXT NOT NULL,
    sender_name TEXT NOT NULL,
    body        TEXT NOT NULL,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- +goose Down
DROP TABLE IF EXISTS shared_classroom_chat;
DROP TABLE IF EXISTS shared_classroom_rooms;
DROP TABLE IF EXISTS shared_concern_reports;
DROP TABLE IF EXISTS shared_concern_config;
DROP TABLE IF EXISTS shared_checkout_orders;
DROP TABLE IF EXISTS shared_checkout_config;
