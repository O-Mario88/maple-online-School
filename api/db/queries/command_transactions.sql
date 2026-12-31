-- Maple Command › Finance › Payment Transactions Centre: Maple's own payments (maple_payments) beside every
-- school's fee payments in UGX (fin_payments).

-- name: TransactionGroups :many
-- Payments between two instants, grouped by East Africa day, source, provider (a fee's payment method) and status.
WITH t AS (
  SELECT m.at, 'maple'::text AS source, m.provider, m.status, m.amount_ugx AS amount, m.refunded_ugx AS refunded
  FROM maple_payments m
  WHERE m.at >= @since::timestamptz AND m.at < @until::timestamptz
  UNION ALL
  SELECT p.created_at, 'school', p.method, initcap(p.status), p.amount_minor, 0
  FROM fin_payments p
  WHERE p.currency = 'UGX' AND p.created_at >= @since::timestamptz AND p.created_at < @until::timestamptz
)
SELECT (t.at AT TIME ZONE 'Africa/Kampala')::date AS day, t.source, t.provider, t.status,
       count(*)::bigint AS n, sum(t.amount)::bigint AS amount, sum(t.refunded)::bigint AS refunded
FROM t
GROUP BY 1, 2, 3, 4;

-- name: TransactionList :many
-- The newest payments of both kinds. A fee's payer is the parent who paid it, or else the learner.
SELECT * FROM (
  SELECT 'maple'::text AS source, m.id, m.reference, m.at, m.customer, m.customer_kind, m.customer_ref, m.photo_key,
         m.type, m.provider, m.amount_ugx, m.refunded_ugx, m.status, m.settled, m.email <> '' AS has_email,
         m.gateway <> '' AS through_gateway
  FROM maple_payments m
  UNION ALL
  SELECT 'school', p.id, COALESCE(p.receipt_number, 'PAY-' || p.id), p.created_at, u.full_name,
         CASE WHEN u.role = 'parent' THEN 'Parent' ELSE 'Learner' END,
         CASE WHEN u.role = 'parent' THEN 'PRN-' ELSE 'LRN-' END || lpad(u.id::text, 6, '0'), '',
         'School Fee', p.method, p.amount_minor, 0, initcap(p.status), p.status = 'successful', false, false
  FROM fin_payments p
  JOIN accounts_user u ON u.id = CASE
    WHEN EXISTS (SELECT 1 FROM accounts_user g WHERE g.id = p.initiated_by AND g.role = 'parent') THEN p.initiated_by
    ELSE p.student_id END
  WHERE p.currency = 'UGX'
) x
ORDER BY x.at DESC, x.id DESC
LIMIT sqlc.arg(shown)::int;

-- name: LockMaplePayment :one
SELECT * FROM maple_payments WHERE id = $1 FOR UPDATE;

-- name: MaplePaymentByGateway :one
SELECT * FROM maple_payments WHERE gateway = @gateway AND gateway_ref = @gateway_ref FOR UPDATE;

-- name: AddMaplePayment :one
-- A payment recorded on the page (money received outside the gateways) or confirmed by a provider.
INSERT INTO maple_payments (reference, at, customer, customer_kind, customer_ref, email, photo_key, type, provider, gateway,
                            gateway_ref, method, phone, amount_ugx, status, settled, subscription_id, recorded_by,
                            charged_currency, charged_minor)
VALUES (@reference, @at, @customer, @customer_kind, @customer_ref, @email, @photo_key, @type, @provider, @gateway,
        sqlc.narg(gateway_ref), @method, @phone, @amount_ugx, @status, @settled, sqlc.narg(subscription_id), sqlc.narg(recorded_by),
        COALESCE(sqlc.narg(charged_currency)::text, 'UGX'), sqlc.narg(charged_minor))
ON CONFLICT (reference) DO NOTHING
RETURNING id;

-- name: RefundMaplePayment :exec
-- Adds a refund to a payment; the whole amount refunded marks it Refunded.
UPDATE maple_payments
SET refunded_ugx = refunded_ugx + @amount_ugx,
    status = CASE WHEN refunded_ugx + @amount_ugx >= amount_ugx THEN 'Refunded' ELSE status END,
    reason = @reason
WHERE id = @id;

-- name: AddMaplePaymentRefund :exec
INSERT INTO maple_payment_refunds (payment_id, amount_ugx, reason, gateway_ref, by_user)
VALUES (@payment_id, @amount_ugx, @reason, @gateway_ref, sqlc.narg(by_user));

-- name: RetryMaplePayment :exec
-- A failed payment asked for again through its provider waits for the provider's confirmation.
UPDATE maple_payments SET status = 'Pending', gateway = @gateway, gateway_ref = @gateway_ref, reason = '' WHERE id = @id;

-- name: SettleMaplePayment :exec
UPDATE maple_payments SET status = @status, reason = @reason WHERE id = @id;
