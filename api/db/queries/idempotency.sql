-- The first answer to a POST sent with an Idempotency-Key (migration 00020, internal/idempotency).

-- name: ForgetExpiredIdempotentRequests :exec
-- A key is remembered for a day; after that the same key starts a new request.
DELETE FROM idempotent_requests WHERE user_id = $1 AND created_at < $2;

-- name: ClaimIdempotentRequest :execrows
-- One row means this request is the first with the key and runs; none means another request has it.
INSERT INTO idempotent_requests (user_id, key, route, request_hash)
VALUES ($1, $2, $3, $4)
ON CONFLICT (user_id, key) DO NOTHING;

-- name: GetIdempotentRequest :one
SELECT route, request_hash, status, content_type, body
FROM idempotent_requests
WHERE user_id = $1 AND key = $2;

-- name: SaveIdempotentResponse :exec
UPDATE idempotent_requests SET status = $3, content_type = $4, body = $5
WHERE user_id = $1 AND key = $2;

-- name: ReleaseIdempotentRequest :exec
-- The first request failed, so nothing was created: forget the key and let a retry run again.
DELETE FROM idempotent_requests WHERE user_id = $1 AND key = $2 AND status IS NULL;
