-- name: CertificateByCode :one
-- A certificate by the ID printed on it, with its holder's name from their account.
SELECT c.code, u.full_name AS holder, c.title, c.issuer, c.issued_on, c.competencies, c.withdrawn_at
FROM certificates c
JOIN accounts_user u ON u.id = c.holder_id
WHERE c.code = $1;
