-- +goose Up
-- Maple's plans for its own spending (Maple Command › Finance › Corporate Expenses): the budget for a year and for
-- each month, the bills that recur every month, and the cost centres bills are charged to. A page may now also bring
-- forward a year's figure (period YYYY), such as what was spent this year before the bills here were recorded.
ALTER TABLE maple_brought_forward DROP CONSTRAINT maple_brought_forward_period_check;
ALTER TABLE maple_brought_forward ADD CONSTRAINT maple_brought_forward_period_check
    CHECK (period ~ '^(all|[0-9]{4}|[0-9]{4}-[0-9]{2})$');

-- The spending budget for a year (YYYY) or a month (YYYY-MM), in shillings.
CREATE TABLE maple_expense_budgets (
    period     text PRIMARY KEY CHECK (period ~ '^[0-9]{4}(-[0-9]{2})?$'),
    amount_ugx bigint NOT NULL CHECK (amount_ugx >= 0)
);

-- A bill Maple pays every month (hosting, software), with the short badge and colour the page marks it with.
CREATE TABLE maple_recurring_expenses (
    id         bigserial PRIMARY KEY,
    name       text NOT NULL UNIQUE CHECK (char_length(name) BETWEEN 1 AND 120),
    amount_ugx bigint NOT NULL CHECK (amount_ugx > 0),
    badge      text NOT NULL CHECK (char_length(badge) BETWEEN 1 AND 4),
    colour     text NOT NULL CHECK (colour ~ '^#[0-9A-Fa-f]{6}$'),
    position   integer NOT NULL DEFAULT 0,
    active     boolean NOT NULL DEFAULT true
);

-- The parts of Maple a bill can be charged to, in the order the page offers them.
CREATE TABLE maple_cost_centres (
    name     text PRIMARY KEY CHECK (char_length(name) BETWEEN 1 AND 60),
    position integer NOT NULL DEFAULT 0
);

-- +goose Down
DROP TABLE maple_cost_centres;
DROP TABLE maple_recurring_expenses;
DROP TABLE maple_expense_budgets;
DELETE FROM maple_brought_forward WHERE period ~ '^[0-9]{4}$';
ALTER TABLE maple_brought_forward DROP CONSTRAINT maple_brought_forward_period_check;
ALTER TABLE maple_brought_forward ADD CONSTRAINT maple_brought_forward_period_check
    CHECK (period ~ '^(all|[0-9]{4}-[0-9]{2})$');
