-- +goose Up
-- Maple's own operating expenses and vendor bills (Maple Command › Finance › Corporate Expenses): what
-- Maple spends, never a school's money. Each bill keeps its approval trail from recording to payment.
CREATE TABLE maple_expenses (
    id           bigserial PRIMARY KEY,
    ref          text NOT NULL UNIQUE CHECK (ref ~ '^EXP-[0-9]{4}-[0-9]{4,6}$'),
    recorded_on  date NOT NULL,
    description  text NOT NULL CHECK (char_length(description) BETWEEN 1 AND 200),
    category     text NOT NULL CHECK (category IN ('Cloud & Infra', 'Software & AI', 'Salaries & Benefits',
                                                   'Marketing & Growth', 'Contractors & Services', 'Admin & Operations')),
    vendor       text NOT NULL CHECK (char_length(vendor) BETWEEN 1 AND 120),
    cost_centre  text NOT NULL CHECK (char_length(cost_centre) BETWEEN 1 AND 60),
    amount_ugx   bigint NOT NULL CHECK (amount_ugx > 0),
    due_on       date NOT NULL,
    receipt      boolean NOT NULL DEFAULT false,
    status       text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'paid', 'rejected')),
    -- A new bill needs its receipt or invoice from UGX 500,000 (the API checks it when the bill is recorded);
    -- a bill already on file without one stays, and the page shows it has none.
    created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX maple_expenses_recorded ON maple_expenses (recorded_on DESC, id DESC);

-- Who recorded, approved, paid or rejected a bill, and when; the name is kept as it was at the time.
CREATE TABLE maple_expense_steps (
    id          bigserial PRIMARY KEY,
    expense_id  bigint NOT NULL REFERENCES maple_expenses (id) ON DELETE CASCADE,
    by_user_id  bigint REFERENCES accounts_user (id) ON DELETE SET NULL,
    by_name     text NOT NULL CHECK (char_length(by_name) BETWEEN 1 AND 120),
    action      text NOT NULL CHECK (action IN ('recorded', 'approved', 'paid', 'rejected')),
    note        text NOT NULL DEFAULT '' CHECK (char_length(note) <= 300),
    at          timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX maple_expense_steps_expense ON maple_expense_steps (expense_id, at, id);

-- +goose Down
DROP TABLE maple_expense_steps;
DROP TABLE maple_expenses;
