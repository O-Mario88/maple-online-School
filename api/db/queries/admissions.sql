-- Admissions & Leads (internal/admissions). Go owns writes to these tables.

-- name: AdmissionsViewerRoles :many
-- The signed-in person's active roles at a school.
SELECT role FROM institutions_institutionmembership
WHERE institution_id = $1 AND user_id = $2 AND status = 'active';

-- name: AdmissionsTerms :many
-- The school's terms, newest first.
SELECT id, name, start_date, end_date, is_active FROM scheduling_academicterm
WHERE institution_id = $1 ORDER BY start_date DESC, id DESC;

-- name: TermInquiries :many
-- The inquiries made in a term, newest first.
SELECT * FROM school_inquiries
WHERE school_id = $1 AND created_at >= sqlc.arg(starts)::date AND created_at < sqlc.arg(ends)::date + 1
ORDER BY created_at DESC, id DESC
LIMIT 500;

-- name: TermApplications :many
-- The School Network applications sent to the school in a term, and any from another day still waiting for its answer,
-- newest first.
SELECT a.id, a.status, a.submitted_at,
       btrim(concat_ws(' ', a.shared->'applicant'->>'first', a.shared->'applicant'->>'last'))::text AS name,
       COALESCE(a.shared->>'applying_for', '')::text AS applying_for
FROM network_applications a
WHERE a.school_id = $1 AND a.submitted_at IS NOT NULL
  AND (a.status = 'submitted' OR (a.submitted_at >= sqlc.arg(starts)::date AND a.submitted_at < sqlc.arg(ends)::date + 1))
ORDER BY a.submitted_at DESC, a.id DESC
LIMIT 500;

-- name: InquiryOfSchool :one
SELECT * FROM school_inquiries WHERE id = $1 AND school_id = $2 FOR UPDATE;

-- name: MoveInquiry :exec
UPDATE school_inquiries SET stage = $3, moved_at = now(), moved_by = $4 WHERE id = $1 AND school_id = $2;

-- name: EnrolledInTerm :one
-- Inquiries the school moved to Enrolled in a term.
SELECT count(*) FROM school_inquiries
WHERE school_id = $1 AND stage = 'Enrolled' AND moved_at >= sqlc.arg(starts)::date AND moved_at < sqlc.arg(ends)::date + 1;

-- name: NetworkFiguresInTerm :one
-- The School Network's records for a school in a term: profile views, applications started and submitted.
SELECT
    (SELECT COALESCE(sum(views), 0) FROM network_profile_views v
      WHERE v.school_id = sqlc.arg(school_id)::bigint AND v.day >= sqlc.arg(starts)::date AND v.day <= sqlc.arg(ends)::date)::bigint AS views,
    (SELECT count(*) FROM network_applications a
      WHERE a.school_id = sqlc.arg(school_id)::bigint AND a.started_at >= sqlc.arg(starts)::date AND a.started_at < sqlc.arg(ends)::date + 1) AS started,
    (SELECT count(*) FROM network_applications a
      WHERE a.school_id = sqlc.arg(school_id)::bigint AND a.submitted_at IS NOT NULL
        AND a.submitted_at >= sqlc.arg(starts)::date AND a.submitted_at < sqlc.arg(ends)::date + 1) AS submitted;

-- name: BroughtForward :many
-- A school's figures from before its records, for one page and term.
SELECT measure, amount FROM school_brought_forward WHERE school_id = $1 AND page = $2 AND term_id = $3;

-- name: SchoolCampaigns :many
SELECT * FROM school_campaigns WHERE school_id = $1 ORDER BY position, created_at DESC, id DESC LIMIT 50;

-- name: CreateCampaign :one
INSERT INTO school_campaigns (school_id, title, sub, status, photo_key, position, created_by)
VALUES ($1, $2, $3, 'Scheduled',
        (SELECT c.photo_key FROM school_campaigns c WHERE c.school_id = $1 AND c.photo_key IS NOT NULL ORDER BY c.position, c.id LIMIT 1),
        COALESCE((SELECT min(c.position) FROM school_campaigns c WHERE c.school_id = $1), 0) - 1, $4)
RETURNING *;

-- name: LogInquiryExport :exec
INSERT INTO school_inquiry_exports (school_id, exported_by, by_name, purpose, count) VALUES ($1, $2, $3, $4, $5);

-- name: AdmissionsPersonName :one
SELECT full_name FROM accounts_user WHERE id = $1;

-- name: GrowthRecordsInTerm :one
-- What Maple's records count for School Growth in a term: likes and approved comments on the school's own posts, and the
-- times the school was saved.
SELECT
    (SELECT count(*) FROM net_reactions r JOIN net_posts p ON p.id = r.post_id
      WHERE p.author_school_id = sqlc.arg(school_id)::bigint AND p.status = 'published' AND r.kind = 'like'
        AND r.created_at >= sqlc.arg(starts)::date AND r.created_at < sqlc.arg(ends)::date + 1) AS likes,
    (SELECT count(*) FROM network_saves s
      WHERE s.school_id = sqlc.arg(school_id)::bigint AND s.created_at >= sqlc.arg(starts)::date AND s.created_at < sqlc.arg(ends)::date + 1) AS saves,
    (SELECT count(*) FROM net_comments c JOIN net_posts p ON p.id = c.post_id
      WHERE p.author_school_id = sqlc.arg(school_id)::bigint AND p.status = 'published' AND c.status = 'published'
        AND c.created_at >= sqlc.arg(starts)::date AND c.created_at < sqlc.arg(ends)::date + 1) AS comments;

-- name: GrowthMonths :many
-- Profile views and applications started in each month from the first month to the last.
SELECT to_char(m, 'YYYY-MM')::text AS month,
    (SELECT COALESCE(sum(v.views), 0) FROM network_profile_views v
      WHERE v.school_id = sqlc.arg(school_id)::bigint AND v.day >= m::date AND v.day < (m + interval '1 month')::date)::bigint AS views,
    (SELECT count(*) FROM network_applications a
      WHERE a.school_id = sqlc.arg(school_id)::bigint AND a.started_at >= m AND a.started_at < m + interval '1 month') AS applications
FROM generate_series(date_trunc('month', sqlc.arg(first)::date), date_trunc('month', sqlc.arg(last)::date), interval '1 month') AS m
ORDER BY m;

-- name: GrowthProfile :many
-- What School Growth checks a school's School Network profile for; no row when the school has none.
SELECT blurb, curricula, levels, programs, facilities, pass_rate, admissions_deadline, fee_min_ugx, requirements, established,
       cardinality(gallery)::int AS photos, (verified_at IS NOT NULL)::boolean AS verified
FROM network_profiles WHERE school_id = $1;
