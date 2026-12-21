-- School finance (playbook 11A Tier 1). Go owns these tables (migration 00003).

-- ---- chart of accounts and posting ----------------------------------------------

-- name: EnsureSchoolAccounts :exec
-- The accounts every school needs, created on first use: each default is added only when none of the school's
-- accounts holds its role yet (a school with its own chart keeps it) and its code is free.
INSERT INTO fin_accounts (school_id, code, name, kind, role)
SELECT $1, d.code, d.name, d.kind, d.role
FROM (VALUES ('1000', 'Cash at hand', 'asset', 'cash'),
             ('1010', 'Bank', 'asset', 'bank'),
             ('1020', 'Mobile money clearing', 'asset', 'mobile'),
             ('1030', 'Card clearing', 'asset', 'card'),
             ('1100', 'Student fees receivable', 'asset', 'receivable'),
             ('4000', 'Fee income', 'income', 'fee_income'),
             ('5100', 'Bursaries and scholarships', 'expense', 'bursary')) AS d(code, name, kind, role)
WHERE NOT EXISTS (SELECT 1 FROM fin_accounts a WHERE a.school_id = $1 AND a.role = d.role)
ON CONFLICT (school_id, code) DO NOTHING;

-- name: SchoolAccountByRole :one
SELECT id FROM fin_accounts WHERE school_id = $1 AND role = $2;

-- name: CreateJournal :one
-- created_at is when the money moved; imported history passes its own day, everything else now.
INSERT INTO fin_journals (school_id, kind, reference, memo, created_by, created_at)
VALUES (sqlc.arg(school_id), sqlc.arg(kind), sqlc.arg(reference), sqlc.arg(memo), sqlc.narg(created_by),
        COALESCE(sqlc.narg(created_at)::timestamptz, now()))
RETURNING id;

-- name: AddEntry :exec
INSERT INTO fin_entries (journal_id, account_id, student_id, currency, debit_minor, credit_minor)
VALUES ($1, $2, $3, $4, $5, $6);

-- name: LockSchoolLedger :exec
-- Serialises numbering of invoices and receipts per school.
SELECT pg_advisory_xact_lock(hashtextextended('school-ledger:' || sqlc.arg(school_id)::bigint::text, 0));

-- ---- fee items --------------------------------------------------------------------

-- name: CreateFeeItem :one
INSERT INTO fin_fee_items (school_id, name, amount_minor, currency, term_id, class_level_id, applies_to, grade_group)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
RETURNING *;

-- name: ListFeeItems :many
SELECT *
FROM fin_fee_items WHERE school_id = ANY(sqlc.arg(school_ids)::bigint[]) AND active
ORDER BY school_id, id; -- the order the school set its fees up in (tuition first, as it added them)

-- name: FeeItemsByID :many
SELECT *
FROM fin_fee_items WHERE id = ANY(sqlc.arg(ids)::bigint[]) AND active;

-- ---- invoices -----------------------------------------------------------------------

-- name: FinanceClass :one
SELECT id, institution_id, title FROM classes_class WHERE id = $1;

-- name: CountSchoolInvoices :one
SELECT count(*) FROM fin_invoices WHERE school_id = $1;

-- name: OpenInvoiceForTerm :one
SELECT EXISTS (SELECT 1 FROM fin_invoices
               WHERE school_id = $1 AND student_id = $2 AND term_id = $3 AND status <> 'void');

-- name: CreateInvoice :one
INSERT INTO fin_invoices (school_id, student_id, term_id, class_id, number, currency, total_minor, due_date, journal_id, issued_by, created_at)
VALUES (sqlc.arg(school_id), sqlc.arg(student_id), sqlc.narg(term_id), sqlc.narg(class_id), sqlc.arg(number), sqlc.arg(currency),
        sqlc.arg(total_minor), sqlc.narg(due_date), sqlc.arg(journal_id), sqlc.narg(issued_by), COALESCE(sqlc.narg(created_at)::timestamptz, now()))
RETURNING id;

-- name: AddInvoiceLine :exec
INSERT INTO fin_invoice_lines (invoice_id, fee_item_id, description, amount_minor) VALUES ($1, $2, $3, $4);

-- name: ListInvoices :many
-- Finance staff see their schools' invoices; learners see their own.
SELECT i.id, i.school_id, i.student_id, u.full_name AS student_name, i.term_id, i.class_id, i.number, i.currency,
       i.total_minor, i.status, i.due_date, i.created_at, i.voided_at,
       COALESCE((SELECT sum(p.amount_minor) FROM fin_payments p WHERE p.invoice_id = i.id AND p.status = 'successful'), 0)::bigint AS paid_minor,
       (COALESCE((SELECT sum(a.amount_minor) FROM fin_bursary_awards a WHERE a.invoice_id = i.id AND a.reversed_at IS NULL), 0)
         + COALESCE((SELECT sum(d.amount_minor) FROM fin_fee_adjustments d WHERE d.invoice_id = i.id AND d.reversed_at IS NULL), 0))::bigint AS credited_minor
FROM fin_invoices i
JOIN accounts_user u ON u.id = i.student_id
WHERE (i.school_id = ANY(sqlc.arg(finance_schools)::bigint[]) OR i.student_id = ANY(sqlc.arg(learner_ids)::bigint[]))
  AND (sqlc.narg(student)::bigint IS NULL OR i.student_id = sqlc.narg(student))
  AND (sqlc.narg(status)::text IS NULL OR i.status = sqlc.narg(status))
ORDER BY i.created_at DESC, i.id DESC
LIMIT sqlc.arg(page_limit) OFFSET sqlc.arg(page_offset);

-- name: CountInvoices :one
SELECT count(*) FROM fin_invoices i
WHERE (i.school_id = ANY(sqlc.arg(finance_schools)::bigint[]) OR i.student_id = ANY(sqlc.arg(learner_ids)::bigint[]))
  AND (sqlc.narg(student)::bigint IS NULL OR i.student_id = sqlc.narg(student))
  AND (sqlc.narg(status)::text IS NULL OR i.status = sqlc.narg(status));

-- name: GetInvoice :one
SELECT i.id, i.school_id, i.student_id, u.full_name AS student_name, i.term_id, i.class_id, i.number, i.currency,
       i.total_minor, i.status, i.due_date, i.created_at, i.voided_at,
       COALESCE((SELECT sum(p.amount_minor) FROM fin_payments p WHERE p.invoice_id = i.id AND p.status = 'successful'), 0)::bigint AS paid_minor,
       (COALESCE((SELECT sum(a.amount_minor) FROM fin_bursary_awards a WHERE a.invoice_id = i.id AND a.reversed_at IS NULL), 0)
         + COALESCE((SELECT sum(d.amount_minor) FROM fin_fee_adjustments d WHERE d.invoice_id = i.id AND d.reversed_at IS NULL), 0))::bigint AS credited_minor
FROM fin_invoices i
JOIN accounts_user u ON u.id = i.student_id
WHERE i.id = $1;

-- name: InvoiceLines :many
SELECT id, invoice_id, fee_item_id, description, amount_minor FROM fin_invoice_lines
WHERE invoice_id = ANY(sqlc.arg(invoice_ids)::bigint[]) ORDER BY id;

-- name: SetInvoiceStatus :exec
UPDATE fin_invoices SET status = sqlc.arg(status)::text,
    voided_at = CASE WHEN sqlc.arg(status)::text = 'void' THEN now() ELSE voided_at END
WHERE id = sqlc.arg(id);

-- ---- payments ------------------------------------------------------------------------

-- name: CreatePayment :one
INSERT INTO fin_payments (school_id, student_id, invoice_id, amount_minor, currency, method, status, payer_phone,
                          provider, provider_reference, payer_reference, idempotency_key, initiated_by, created_at, recorded_at)
VALUES (sqlc.arg(school_id), sqlc.arg(student_id), sqlc.narg(invoice_id), sqlc.arg(amount_minor), sqlc.arg(currency), sqlc.arg(method),
        sqlc.arg(status), sqlc.arg(payer_phone), sqlc.arg(provider), sqlc.narg(provider_reference), sqlc.narg(payer_reference), sqlc.narg(idempotency_key),
        sqlc.narg(initiated_by), COALESCE(sqlc.narg(created_at)::timestamptz, now()), sqlc.arg(recorded_at))
RETURNING id;

-- name: RecentPaymentLike :one
-- The latest successful payment of this amount on the invoice entered since a moment (audit PV-001).
SELECT id, COALESCE(receipt_number, '')::text AS receipt_number, recorded_at
FROM fin_payments
WHERE invoice_id = $1 AND amount_minor = $2 AND status = 'successful' AND recorded_at >= $3
ORDER BY recorded_at DESC
LIMIT 1;

-- name: PaymentByIdempotencyKey :one
SELECT id FROM fin_payments WHERE school_id = $1 AND idempotency_key = $2;

-- name: SchoolStaffInRoles :many
-- The active staff of a school in one of these roles, e.g. who runs its fees.
SELECT DISTINCT user_id FROM institutions_institutionmembership
WHERE institution_id = $1 AND status = 'active' AND role = ANY(sqlc.arg(roles)::text[]);

-- name: InvoicePendingMinor :one
-- What the invoice's open payment prompts hold back: only prompts started since `since` count.
SELECT COALESCE(sum(amount_minor), 0)::bigint FROM fin_payments
WHERE invoice_id = sqlc.arg(invoice_id) AND status = 'pending' AND created_at > sqlc.arg(since);

-- name: SetPaymentProviderReference :exec
UPDATE fin_payments SET provider_reference = $2 WHERE id = $1;

-- name: LockPaymentByProviderReference :one
SELECT id, school_id, student_id, invoice_id, amount_minor, currency, method, status
FROM fin_payments WHERE provider = $1 AND provider_reference = $2
FOR UPDATE;

-- name: LockPayment :one
SELECT id, school_id, student_id, invoice_id, amount_minor, currency, method, status,
       COALESCE(receipt_number, '')::text AS receipt_number
FROM fin_payments WHERE id = $1
FOR UPDATE;

-- name: ReversePayment :exec
UPDATE fin_payments
SET status = 'reversed', reversal_reason = sqlc.arg(reversal_reason),
    reversed_at = now(), reversal_journal_id = sqlc.narg(reversal_journal_id)
WHERE id = sqlc.arg(id);

-- name: ReverseInvoiceBursaryAwards :exec
-- Voiding an invoice keeps its awards, marked reversed by the void's journal.
UPDATE fin_bursary_awards SET reversed_at = now(), reversal_journal_id = sqlc.arg(journal_id)
WHERE invoice_id = sqlc.arg(invoice_id) AND reversed_at IS NULL;

-- name: CountSchoolReceipts :one
SELECT count(*) FROM fin_payments WHERE school_id = $1 AND receipt_number IS NOT NULL;

-- name: CompletePayment :exec
-- A payment recorded for an earlier day completes on that day (its created_at); a live one now.
UPDATE fin_payments SET status = 'successful', journal_id = sqlc.narg(journal_id), receipt_number = sqlc.narg(receipt_number),
    completed_at = CASE WHEN sqlc.arg(backdated)::boolean THEN created_at ELSE now() END
WHERE id = sqlc.arg(id);

-- name: FailPayment :exec
UPDATE fin_payments SET status = 'failed', failure_reason = $2, completed_at = now()
WHERE id = $1 AND status = 'pending';

-- name: GetPayment :one
SELECT p.id, p.school_id, p.student_id, u.full_name AS student_name, p.invoice_id, p.amount_minor, p.currency, p.method,
       p.status, p.payer_phone, p.provider, p.provider_reference, p.failure_reason, p.receipt_number,
       p.created_at, p.completed_at, s.name AS school_name, COALESCE(i.number, '')::text AS invoice_number
FROM fin_payments p
JOIN accounts_user u ON u.id = p.student_id
JOIN institutions_institution s ON s.id = p.school_id
LEFT JOIN fin_invoices i ON i.id = p.invoice_id
WHERE p.id = $1;

-- name: ListSchoolPayments :many
-- A school's payments, newest first, for its finance staff.
SELECT p.id, p.school_id, p.student_id, u.full_name AS student_name, p.invoice_id, p.amount_minor, p.currency, p.method,
       p.status, p.payer_phone, p.provider, p.provider_reference, p.failure_reason, p.receipt_number,
       p.created_at, p.completed_at, s.name AS school_name, COALESCE(i.number, '')::text AS invoice_number
FROM fin_payments p
JOIN accounts_user u ON u.id = p.student_id
JOIN institutions_institution s ON s.id = p.school_id
LEFT JOIN fin_invoices i ON i.id = p.invoice_id
WHERE p.school_id = $1
ORDER BY p.created_at DESC, p.id DESC
LIMIT sqlc.arg(page_limit) OFFSET sqlc.arg(page_offset);

-- name: InvoicePayments :many
-- An invoice's settled payments, newest first: the history and receipts its family sees.
SELECT p.id, p.school_id, p.student_id, u.full_name AS student_name, p.invoice_id, p.amount_minor, p.currency, p.method,
       p.status, p.payer_phone, p.provider, p.provider_reference, p.failure_reason, p.receipt_number,
       p.created_at, p.completed_at, s.name AS school_name, COALESCE(i.number, '')::text AS invoice_number
FROM fin_payments p
JOIN accounts_user u ON u.id = p.student_id
JOIN institutions_institution s ON s.id = p.school_id
LEFT JOIN fin_invoices i ON i.id = p.invoice_id
WHERE p.invoice_id = $1 AND p.status = 'successful'
ORDER BY coalesce(p.completed_at, p.created_at) DESC, p.id DESC;

-- name: StatementNames :one
-- The learner and school a printed statement names.
SELECT u.full_name AS student_name, s.name AS school_name
FROM accounts_user u, institutions_institution s WHERE u.id = sqlc.arg(student_id) AND s.id = sqlc.arg(school_id);

-- name: CountSchoolPayments :one
SELECT count(*) FROM fin_payments WHERE school_id = $1;

-- name: OverdueBalances :many
-- Each learner at a school who owes more than has fallen due by today in Kampala. With an
-- installment plan for the invoice's term, the share due is the plan's percentages whose day has
-- passed; without one, the whole invoice once its due date passes. Payments and bursary awards both
-- settle it. oldest_due is the first day an unpaid share fell due.
WITH today AS (SELECT (now() AT TIME ZONE 'Africa/Kampala')::date AS d),
inv AS (
    SELECT i.id, i.student_id, i.currency, i.total_minor, i.due_date, i.term_id, i.school_id,
           (COALESCE((SELECT sum(p.amount_minor) FROM fin_payments p WHERE p.invoice_id = i.id AND p.status = 'successful'), 0)
            + COALESCE((SELECT sum(a.amount_minor) FROM fin_bursary_awards a WHERE a.invoice_id = i.id AND a.reversed_at IS NULL), 0)
         + COALESCE((SELECT sum(d.amount_minor) FROM fin_fee_adjustments d WHERE d.invoice_id = i.id AND d.reversed_at IS NULL), 0))::bigint AS settled,
           EXISTS (SELECT 1 FROM fin_installments f WHERE f.school_id = i.school_id AND f.term_id = i.term_id) AS planned
    FROM fin_invoices i
    WHERE i.school_id = $1 AND i.status <> 'void'
),
owed AS (
    SELECT inv.student_id, inv.currency,
           (CASE WHEN inv.planned THEN
                (SELECT COALESCE(sum(f.percent), 0) FROM fin_installments f, today
                 WHERE f.school_id = inv.school_id AND f.term_id = inv.term_id AND f.due_date < today.d) * inv.total_minor / 100
            WHEN inv.due_date < (SELECT d FROM today) THEN inv.total_minor
            ELSE 0 END - inv.settled)::bigint AS overdue,
           (CASE WHEN inv.planned THEN
                (SELECT min(c.due_date) FROM today,
                        (SELECT f.due_date, sum(f.percent) OVER (ORDER BY f.position) AS upto
                         FROM fin_installments f WHERE f.school_id = inv.school_id AND f.term_id = inv.term_id) c
                 WHERE c.due_date < today.d AND c.upto * inv.total_minor > 100 * inv.settled)
            ELSE inv.due_date END)::date AS since
    FROM inv
)
SELECT o.student_id, u.full_name AS student_name, o.currency, sum(o.overdue)::bigint AS balance_minor,
       min(o.since)::date AS oldest_due, s.name AS school_name
FROM owed o
JOIN accounts_user u ON u.id = o.student_id
JOIN institutions_institution s ON s.id = $1
WHERE o.overdue > 0
GROUP BY o.student_id, u.full_name, o.currency, s.name
ORDER BY min(o.since), o.student_id;

-- name: RemindedRecently :one
-- Whether the learner had a fees reminder in the last day, so a second press doesn't nag the family.
SELECT EXISTS (SELECT 1 FROM inbox_notifications
               WHERE user_id = $1 AND kind = 'fee_reminder' AND created_at > now() - interval '1 day')::boolean;

-- ---- installment plans --------------------------------------------------------------

-- name: SchoolInstallments :many
SELECT id, school_id, term_id, position, title, due_date, percent FROM fin_installments
WHERE school_id = sqlc.arg(school_id) AND (sqlc.narg(term_id)::bigint IS NULL OR term_id = sqlc.narg(term_id))
ORDER BY term_id, position;

-- name: ClearInstallments :exec
DELETE FROM fin_installments WHERE school_id = $1 AND term_id = $2;

-- name: AddInstallment :exec
INSERT INTO fin_installments (school_id, term_id, position, title, due_date, percent)
VALUES ($1, $2, $3, $4, $5, $6);

-- name: TermSchool :one
SELECT institution_id FROM scheduling_academicterm WHERE id = $1;

-- ---- bursaries and scholarships ------------------------------------------------------

-- name: CreateBursary :one
INSERT INTO fin_bursaries (school_id, name, percent, applies_to, budget_minor, currency, created_by)
VALUES ($1, $2, $3, $4, $5, $6, $7)
RETURNING id;

-- name: SchoolBursaries :many
-- Each bursary with what it has awarded so far and to how many learners.
SELECT b.id, b.school_id, b.name, b.percent, b.applies_to, b.budget_minor, b.currency, b.created_at,
       COALESCE(sum(a.amount_minor), 0)::bigint AS awarded_minor, count(DISTINCT a.student_id)::int AS learners
FROM fin_bursaries b
LEFT JOIN fin_bursary_awards a ON a.bursary_id = b.id AND a.reversed_at IS NULL
WHERE b.school_id = $1
GROUP BY b.id
ORDER BY b.created_at, b.id;

-- name: LockBursary :one
SELECT b.id, b.school_id, b.name, b.percent, b.applies_to, b.budget_minor, b.currency,
       COALESCE((SELECT sum(a.amount_minor) FROM fin_bursary_awards a WHERE a.bursary_id = b.id AND a.reversed_at IS NULL), 0)::bigint AS awarded_minor
FROM fin_bursaries b WHERE b.id = $1
FOR UPDATE;

-- name: BursaryAwardExists :one
SELECT EXISTS (SELECT 1 FROM fin_bursary_awards WHERE bursary_id = $1 AND invoice_id = $2)::boolean;

-- name: InvoiceTuitionMinor :one
-- The tuition on an invoice: its lines named for tuition.
SELECT COALESCE(sum(amount_minor), 0)::bigint FROM fin_invoice_lines
WHERE invoice_id = $1 AND description ILIKE '%tuition%';

-- name: CreateBursaryAward :one
INSERT INTO fin_bursary_awards (bursary_id, invoice_id, student_id, amount_minor, journal_id, awarded_by)
VALUES ($1, $2, $3, $4, $5, $6)
RETURNING id, created_at;

-- name: CountSchoolBursaryAwards :one
SELECT count(*) FROM fin_bursary_awards a JOIN fin_bursaries b ON b.id = a.bursary_id WHERE b.school_id = $1 AND a.reversed_at IS NULL;

-- ---- statements and reports ------------------------------------------------------------

-- name: StudentStatement :many
-- The student's fees account at one school: charges are debits, payments credits.
SELECT j.created_at, j.kind, j.reference, j.memo, e.currency, e.debit_minor, e.credit_minor
FROM fin_entries e
JOIN fin_journals j ON j.id = e.journal_id
JOIN fin_accounts a ON a.id = e.account_id
WHERE a.school_id = $1 AND a.role = 'receivable' AND e.student_id = $2
ORDER BY j.created_at, j.id;

-- name: FeesTerm :one
-- The term Fees & Finance opens on: the active one, else the latest.
SELECT id FROM scheduling_academicterm WHERE institution_id = $1
ORDER BY is_active DESC, CASE WHEN is_active THEN start_date END, start_date DESC LIMIT 1;

-- name: SchoolFeesCurrency :one
-- The currency most of the school's invoices are in; empty when it has billed nobody.
SELECT COALESCE((SELECT i.currency FROM fin_invoices i WHERE i.school_id = $1 AND i.status <> 'void'
  GROUP BY i.currency ORDER BY count(*) DESC, i.currency LIMIT 1), '')::text;

-- name: SchoolSummary :one
-- What the term's invoices bill, what was paid on them and what they still owe; every invoice when the school has no
-- terms. Payments still pending count for the whole school.
WITH billed AS (
  SELECT i.total_minor,
    COALESCE((SELECT sum(p.amount_minor) FROM fin_payments p WHERE p.invoice_id = i.id AND p.status = 'successful'), 0) AS paid,
    COALESCE((SELECT sum(a.amount_minor) FROM fin_bursary_awards a WHERE a.invoice_id = i.id AND a.reversed_at IS NULL), 0)
      + COALESCE((SELECT sum(d.amount_minor) FROM fin_fee_adjustments d WHERE d.invoice_id = i.id AND d.reversed_at IS NULL), 0) AS credited
  FROM fin_invoices i
  WHERE i.school_id = sqlc.arg(school_id)::bigint AND i.status <> 'void' AND i.currency = sqlc.arg(currency)::text
    AND (sqlc.narg(term_id)::bigint IS NULL OR i.term_id = sqlc.narg(term_id)::bigint)
)
SELECT COALESCE(sum(total_minor), 0)::bigint AS billed_minor, COALESCE(sum(paid), 0)::bigint AS collected_minor,
  COALESCE(sum(total_minor - paid - credited), 0)::bigint AS outstanding_minor,
  (SELECT count(*) FROM fin_payments WHERE school_id = sqlc.arg(school_id)::bigint AND status = 'pending')::bigint AS pending_payments
FROM billed;

-- name: JournalExport :many
-- Every posted line for a school, for QuickBooks / Xero import.
SELECT j.id AS journal_id, j.created_at, j.kind, j.reference, j.memo, a.code AS account_code, a.name AS account_name,
       COALESCE(u.full_name, '')::text AS student_name, e.currency, e.debit_minor, e.credit_minor
FROM fin_entries e
JOIN fin_journals j ON j.id = e.journal_id
JOIN fin_accounts a ON a.id = e.account_id
LEFT JOIN accounts_user u ON u.id = e.student_id
WHERE j.school_id = $1
ORDER BY j.created_at, j.id, e.id;

-- ---- fee adjustments and the student ledger ----------------------------------------------------------------------

-- name: CountSchoolAdjustments :one
SELECT count(*) FROM fin_fee_adjustments WHERE school_id = $1;

-- name: CreateFeeAdjustment :one
INSERT INTO fin_fee_adjustments (school_id, invoice_id, student_id, amount_minor, reason, journal_id, adjusted_by, created_at)
VALUES (sqlc.arg(school_id), sqlc.arg(invoice_id), sqlc.arg(student_id), sqlc.arg(amount_minor), sqlc.arg(reason), sqlc.arg(journal_id),
        sqlc.narg(adjusted_by), COALESCE(sqlc.narg(created_at)::timestamptz, now()))
RETURNING id, created_at;

-- name: ReverseInvoiceAdjustments :exec
-- Voiding an invoice keeps its adjustments, marked reversed by the void's journal.
UPDATE fin_fee_adjustments SET reversed_at = now(), reversal_journal_id = sqlc.arg(journal_id)
WHERE invoice_id = sqlc.arg(invoice_id) AND reversed_at IS NULL;

-- name: LedgerStudent :one
-- The learner a ledger is for: their name, admission number, whether they board, their class at the school and
-- whether they are still on its roll.
SELECT u.full_name, COALESCE(sp.student_id_number, '')::text AS admission, COALESCE(sp.residence, 'day')::text AS residence,
       COALESCE((SELECT c.title FROM classes_classenrollment ce JOIN classes_class c ON c.id = ce.enrolled_class_id
                 WHERE ce.student_id = u.id AND ce.status = 'active' AND c.institution_id = sqlc.arg(school_id)
                   AND c.institution_subject_id IS NULL -- the home class, as the gate scanner names it
                 ORDER BY ce.enrolled_at DESC, ce.id DESC LIMIT 1), '')::text AS class_title,
       EXISTS (SELECT 1 FROM institutions_institutionmembership m WHERE m.user_id = u.id AND m.institution_id = sqlc.arg(school_id)
               AND m.role = 'student' AND m.status = 'active')::boolean AS active
FROM accounts_user u
LEFT JOIN accounts_studentprofile sp ON sp.user_id = u.id
WHERE u.id = sqlc.arg(student_id);

-- name: LedgerTerm :one
-- The term a ledger shows: the one asked for, else the one under way, else the active one, else the latest.
SELECT id, name, start_date, end_date FROM scheduling_academicterm
WHERE institution_id = sqlc.arg(school_id) AND (sqlc.narg(id)::bigint IS NULL OR id = sqlc.narg(id))
ORDER BY (current_date BETWEEN start_date AND end_date) DESC, is_active DESC, start_date DESC LIMIT 1;

-- name: LedgerEntries :many
-- Every posting to the learner's fees account at the school, with what it came from: its invoice and term, its
-- payment (method and reference) and who posted it.
SELECT j.id AS journal_id, j.created_at, j.kind, j.reference, j.memo, e.debit_minor, e.credit_minor,
       COALESCE(u.full_name, '')::text AS posted_by,
       p.id AS payment_id, COALESCE(p.method, '')::text AS method, COALESCE(p.payer_reference, p.provider_reference, '')::text AS payment_reference,
       COALESCE(p.invoice_id, inv.id, adj.invoice_id, 0)::bigint AS invoice_id,
       COALESCE(t.name, '')::text AS term_name,
       COALESCE(adj.reason, '')::text AS reason
FROM fin_entries e
JOIN fin_journals j ON j.id = e.journal_id
JOIN fin_accounts a ON a.id = e.account_id
LEFT JOIN accounts_user u ON u.id = j.created_by
LEFT JOIN fin_payments p ON p.journal_id = j.id OR p.reversal_journal_id = j.id
LEFT JOIN fin_invoices inv ON inv.journal_id = j.id
LEFT JOIN fin_fee_adjustments adj ON adj.journal_id = j.id
LEFT JOIN scheduling_academicterm t ON t.id = inv.term_id
WHERE a.school_id = sqlc.arg(school_id) AND a.role = 'receivable' AND e.student_id = sqlc.arg(student_id)
ORDER BY j.created_at, j.id;

-- name: LedgerInvoiceLines :many
-- The fee items on the learner's invoices for a term that weren't cancelled, in the order the school set them up.
SELECT l.fee_item_id, l.description, l.amount_minor
FROM fin_invoice_lines l JOIN fin_invoices i ON i.id = l.invoice_id
WHERE i.school_id = sqlc.arg(school_id) AND i.student_id = sqlc.arg(student_id) AND i.term_id = sqlc.arg(term_id) AND i.status <> 'void'
ORDER BY COALESCE(l.fee_item_id, 0), l.id;

-- name: SchoolBoardingItems :many
SELECT id, name FROM fin_fee_items WHERE school_id = $1 AND applies_to = 'boarding' AND active ORDER BY id;

-- name: LedgerJournalLines :many
-- The double entries of the journals that touch a learner's fees account, for an accounting package's import.
SELECT j.id AS journal_id, j.created_at, j.kind, j.reference, j.memo, a.code AS account_code, a.name AS account_name,
       e.debit_minor, e.credit_minor
FROM fin_entries e
JOIN fin_journals j ON j.id = e.journal_id
JOIN fin_accounts a ON a.id = e.account_id
WHERE j.id = ANY(sqlc.arg(journal_ids)::bigint[]) AND e.student_id = sqlc.arg(student_id)
ORDER BY j.created_at, j.id, e.id;
