-- Maple's own books (internal/books): Maple's operating expenses and vendor bills.

-- name: MapleExpenses :many
SELECT id, ref, recorded_on, description, category, vendor, cost_centre, amount_ugx, due_on, receipt, status
FROM maple_expenses
ORDER BY recorded_on DESC, id DESC
LIMIT 500;

-- name: MapleExpenseSteps :many
SELECT expense_id, by_user_id, by_name, action, note, at
FROM maple_expense_steps
WHERE expense_id = ANY(@expense_ids::bigint[])
ORDER BY at, id;

-- name: MapleExpenseByRef :one
SELECT id, ref, recorded_on, description, category, vendor, cost_centre, amount_ugx, due_on, receipt, status
FROM maple_expenses
WHERE ref = @ref
FOR UPDATE;

-- name: LockMapleExpenseNumbers :exec
-- Bills are numbered one after another within a year; this keeps two admins from taking the same number.
SELECT pg_advisory_xact_lock(hashtextextended('maple-expense-ref', 0));

-- name: LastMapleExpenseNumber :one
SELECT COALESCE(max(substring(ref FROM char_length(@prefix::text) + 1)::int), 0)::int AS n
FROM maple_expenses
WHERE ref LIKE @prefix::text || '%';

-- name: AddMapleExpense :one
INSERT INTO maple_expenses (ref, recorded_on, description, category, vendor, cost_centre, amount_ugx, due_on, receipt)
VALUES (@ref, @recorded_on, @description, @category, @vendor, @cost_centre, @amount_ugx, @due_on, @receipt)
RETURNING id, ref, recorded_on, description, category, vendor, cost_centre, amount_ugx, due_on, receipt, status;

-- name: AddMapleExpenseStep :exec
INSERT INTO maple_expense_steps (expense_id, by_user_id, by_name, action, note)
VALUES (@expense_id, @by_user_id, @by_name, @action, @note);

-- name: SetMapleExpenseStatus :exec
UPDATE maple_expenses SET status = @status WHERE id = @id;

-- name: MapleAdminName :one
SELECT COALESCE(NULLIF(full_name, ''), email)::text AS name FROM accounts_user WHERE id = @id;

-- name: MapleExpenseBudgets :many
-- The spending budget for each year (YYYY) and month (YYYY-MM) Maple has set one for.
SELECT period, amount_ugx
FROM maple_expense_budgets
ORDER BY period;

-- name: MapleRecurringExpenses :many
-- The bills Maple still pays every month, in the page's order.
SELECT name, amount_ugx, badge, colour
FROM maple_recurring_expenses
WHERE active
ORDER BY position, id;

-- name: MapleCostCentres :many
-- The cost centres a bill can be charged to, in the page's order.
SELECT name
FROM maple_cost_centres
ORDER BY position, name;
