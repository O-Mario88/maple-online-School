-- A school's payment link for one invoice (migration 00093).

-- name: AddPayLink :one
INSERT INTO fin_pay_links (token_hash, invoice_id, issued_by, expires_at)
VALUES ($1, $2, $3, $4)
RETURNING id, expires_at;

-- name: PayLinkByHash :one
-- The link a token opens, with the names the page shows: the school, the invoice's term when it has one and that
-- term's academic year, the level of the class it billed, the learner's photo, and the guardian whose link to the
-- learner the school approved (the first by name when there are several).
SELECT l.id, l.invoice_id, l.expires_at, s.name AS school_name, COALESCE(t.name, '')::text AS term_name,
  COALESCE(to_char(t.start_date, 'YYYY'), '')::text AS academic_year,
  COALESCE(cl.name, '')::text AS level_name,
  COALESCE(su.photo_key, '')::text AS learner_photo_key,
  COALESCE((SELECT pu.full_name FROM accounts_studentprofile sp
            JOIN parent_portal_parentstudentlink pl ON pl.student_profile_id = sp.id AND pl.consent_status = 'approved'
            JOIN accounts_parentprofile pp ON pp.id = pl.parent_profile_id
            JOIN accounts_user pu ON pu.id = pp.user_id AND pu.is_active
            WHERE sp.user_id = i.student_id ORDER BY pu.full_name, pu.id LIMIT 1), '')::text AS guardian_name
FROM fin_pay_links l
JOIN fin_invoices i ON i.id = l.invoice_id
JOIN institutions_institution s ON s.id = i.school_id
JOIN accounts_user su ON su.id = i.student_id
LEFT JOIN scheduling_academicterm t ON t.id = i.term_id
LEFT JOIN classes_class c ON c.id = i.class_id
LEFT JOIN curriculum_classlevel cl ON cl.id = c.class_level_id
WHERE l.token_hash = $1;
