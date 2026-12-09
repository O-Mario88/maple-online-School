-- Maple's own contracts with schools (internal/books).

-- name: MapleContracts :many
SELECT id, number, institution, reference, type, value_ugx, discount_pct, discount_approved_by, commission_pct,
       starts_on, ends_on, billing, stage, milestone, milestone_on, end_reason, account_manager, contact_email
FROM maple_contracts
-- The register: the contracts added last on top; of those added together, signed (and ended) ones by number, newest
-- first, then the pipeline in the order it was drafted.
ORDER BY created_at DESC,
         stage IN ('Signed', 'Terminated') DESC,
         CASE WHEN stage IN ('Signed', 'Terminated') THEN number END DESC,
         number
LIMIT 1000;

-- name: MapleContractByNumber :one
SELECT id, number, institution, reference, type, value_ugx, discount_pct, discount_approved_by, commission_pct,
       starts_on, ends_on, billing, stage, milestone, milestone_on, end_reason, account_manager, contact_email
FROM maple_contracts
WHERE number = @number
FOR UPDATE;

-- name: MapleContractEvents :many
SELECT contract_id, by_name, kind, action, at
FROM maple_contract_events
WHERE contract_id = ANY(@ids::bigint[])
ORDER BY contract_id, at DESC, id DESC;

-- name: LockMapleContractNumbers :exec
SELECT pg_advisory_xact_lock(hashtext('maple-contract-number'));

-- name: LastMapleContractNumber :one
SELECT COALESCE(MAX(substring(number FROM 10)::int), 0)::int
FROM maple_contracts
WHERE number LIKE @prefix::text || '%';

-- name: AddMapleContract :one
INSERT INTO maple_contracts (number, institution, reference, type, value_ugx, discount_pct, discount_approved_by,
                             commission_pct, starts_on, ends_on, billing, milestone, milestone_on)
VALUES (@number, @institution, @reference, @type, @value_ugx, @discount_pct, @discount_approved_by,
        @commission_pct, @starts_on, @ends_on, @billing, @milestone, sqlc.narg('milestone_on'))
RETURNING id;

-- name: SetMapleContractStage :exec
UPDATE maple_contracts SET stage = @stage, milestone = @milestone, milestone_on = sqlc.narg('milestone_on')
WHERE id = @id;

-- name: RenewMapleContract :exec
UPDATE maple_contracts SET starts_on = @starts_on, ends_on = @ends_on, value_ugx = @value_ugx,
                           milestone = @milestone, milestone_on = @starts_on
WHERE id = @id;

-- name: SetMapleContractDiscount :exec
UPDATE maple_contracts SET discount_pct = @discount_pct, discount_approved_by = @discount_approved_by
WHERE id = @id;

-- name: EndMapleContract :exec
UPDATE maple_contracts SET stage = 'Terminated', end_reason = @end_reason, milestone = '', milestone_on = NULL
WHERE id = @id;

-- name: AddMapleContractEvent :exec
INSERT INTO maple_contract_events (contract_id, by_user_id, by_name, kind, action)
VALUES (@contract_id, @by_user_id, @by_name, @kind, @action);

-- name: SetMapleContractManager :exec
UPDATE maple_contracts SET account_manager = @account_manager
WHERE id = @id;
