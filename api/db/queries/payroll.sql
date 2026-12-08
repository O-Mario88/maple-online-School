-- Maple's own payroll (internal/books): its staff, their salary history and the monthly runs.

-- name: MapleStaff :many
SELECT id, ref, name, department, employment, gross_ugx, photo_key
FROM maple_staff
ORDER BY ref;

-- name: MapleStaffByRef :one
SELECT id, ref, gross_ugx
FROM maple_staff
WHERE ref = @ref
FOR UPDATE;

-- name: SetMapleStaffGross :exec
UPDATE maple_staff SET gross_ugx = @gross_ugx WHERE id = @id;

-- name: AddMapleSalaryChange :exec
INSERT INTO maple_salary_changes (staff_id, effective_on, gross_ugx, reason, approved_by, by_user_id)
VALUES (@staff_id, @effective_on, @gross_ugx, @reason, @approved_by, @by_user_id);

-- name: MapleSalaryChanges :many
SELECT c.staff_id, c.effective_on, c.gross_ugx, c.reason, c.approved_by,
       COALESCE(NULLIF(u.full_name, ''), '')::text AS by_name
FROM maple_salary_changes c
LEFT JOIN accounts_user u ON u.id = c.by_user_id
ORDER BY c.staff_id, c.effective_on, c.id;

-- name: MaplePayrollRuns :many
SELECT id, period, status, prepared_by_user_id, prepared_by
FROM maple_payroll_runs
ORDER BY period DESC
LIMIT 24;

-- name: MaplePayrollRunByPeriod :one
SELECT id, period, status, prepared_by_user_id, prepared_by
FROM maple_payroll_runs
WHERE period = @period
FOR UPDATE;

-- name: AddMaplePayrollRun :one
INSERT INTO maple_payroll_runs (period) VALUES (@period)
ON CONFLICT (period) DO NOTHING
RETURNING id;

-- name: SubmitMaplePayrollRun :exec
UPDATE maple_payroll_runs
SET status = 'pending', prepared_by_user_id = @prepared_by_user_id, prepared_by = @prepared_by
WHERE id = @id;

-- name: SetMaplePayrollRunStatus :exec
UPDATE maple_payroll_runs SET status = @status WHERE id = @id;

-- name: KeepMaplePayrollLines :exec
-- Each person's pay as the run is submitted.
INSERT INTO maple_payroll_lines (run_id, staff_id, employment, gross_ugx)
SELECT @run_id, id, employment, gross_ugx FROM maple_staff;

-- name: MaplePayrollLines :many
SELECT run_id, staff_id, employment, gross_ugx
FROM maple_payroll_lines
WHERE run_id = ANY(@run_ids::bigint[]);

-- name: LastClosedMaplePayrollRun :one
-- The latest approved or paid run before a month, whose lines are "last month" for the variance check.
SELECT id
FROM maple_payroll_runs
WHERE status IN ('approved', 'paid') AND period < @before
ORDER BY period DESC
LIMIT 1;

-- name: MaplePayrollApprovals :many
SELECT run_id, by_user_id, by_name
FROM maple_payroll_approvals
WHERE run_id = ANY(@run_ids::bigint[])
ORDER BY at, id;

-- name: AddMaplePayrollApproval :exec
INSERT INTO maple_payroll_approvals (run_id, by_user_id, by_name) VALUES (@run_id, @by_user_id, @by_name);
