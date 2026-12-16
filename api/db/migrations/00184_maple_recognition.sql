-- +goose Up
-- Maple Command › Finance › Revenue Recognition & Deferred Revenue (/command/finance/revenue-recognition):
-- recognition schedules, configurable recognition rules, upcoming recognition milestones, and audit
-- history. Platform totals, position roll-forward, and 10-month trend live in maple_brought_forward
-- under page = 'recognition'.

CREATE TABLE maple_recognition_items (
    id            bigserial PRIMARY KEY,
    code          text    NOT NULL UNIQUE CHECK (code ~ '^[A-Z]{2,6}-[0-9]{4}-[0-9]{4}$'),
    customer      text    NOT NULL CHECK (char_length(customer) BETWEEN 1 AND 120),
    customer_ref  text    NOT NULL DEFAULT '' CHECK (char_length(customer_ref) <= 40),
    revenue_type  text    NOT NULL CHECK (revenue_type IN ('Subscription', 'Subject Access', 'Marketplace Commission', 'Cancellation')),
    total_ugx     bigint  NOT NULL CHECK (total_ugx > 0),
    cash_ugx      bigint  NOT NULL CHECK (cash_ugx >= 0),
    method        text    NOT NULL CHECK (method IN ('straight', 'access', 'delivery')),
    start_on      date    NOT NULL,
    periods       int     NOT NULL CHECK (periods BETWEEN 1 AND 120),
    delivered     boolean NOT NULL DEFAULT false,
    cancelled_on  date,
    cancel_reason text    NOT NULL DEFAULT '' CHECK (char_length(cancel_reason) <= 300),
    photo_key     text    NOT NULL DEFAULT '',
    position      int     NOT NULL DEFAULT 0,
    updated_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX maple_recognition_items_order ON maple_recognition_items (position ASC, id ASC);

CREATE TABLE maple_recognition_rules (
    id            smallint PRIMARY KEY CHECK (id = 1),
    subscriptions text NOT NULL CHECK (subscriptions IN ('Straight-line over contract', 'Over access period', 'At service delivery')),
    courses       text NOT NULL CHECK (courses IN ('Straight-line over contract', 'Over access period', 'At service delivery')),
    commissions   text NOT NULL CHECK (commissions IN ('Straight-line over contract', 'Over access period', 'At service delivery')),
    updated_by    bigint REFERENCES accounts_user(id) ON DELETE SET NULL,
    updated_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE maple_recognition_events (
    id          bigserial PRIMARY KEY,
    item_id     bigint REFERENCES maple_recognition_items(id) ON DELETE CASCADE,
    kind        text   NOT NULL CHECK (kind IN ('cancelled', 'delivered', 'rules_updated')),
    detail      text   NOT NULL CHECK (char_length(detail) BETWEEN 1 AND 300),
    by_user_id  bigint REFERENCES accounts_user(id) ON DELETE SET NULL,
    at          timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX maple_recognition_events_at ON maple_recognition_events (at DESC, id DESC);

-- +goose Down
DROP TABLE IF EXISTS maple_recognition_events;
DROP TABLE IF EXISTS maple_recognition_rules;
DROP TABLE IF EXISTS maple_recognition_items;
