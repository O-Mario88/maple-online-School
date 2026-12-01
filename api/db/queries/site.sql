-- The public site's content and images (internal/site).

-- name: SiteContent :one
SELECT body FROM site_content WHERE key = $1;

-- name: SiteAsset :one
SELECT content_type, bytes, updated_at FROM site_assets WHERE key = $1;

-- name: SiteFigures :one
-- The homepage's figures, counted: active learners, verified teachers, verified schools, and the
-- countries active people and schools are in.
SELECT
  (SELECT count(*) FROM accounts_user WHERE role = 'student' AND is_active)::bigint AS learners,
  (SELECT count(*) FROM accounts_user WHERE role = 'teacher' AND is_active AND verified_at IS NOT NULL)::bigint AS teachers,
  (SELECT count(*) FROM institutions_institution WHERE is_active AND verified_at IS NOT NULL)::bigint AS schools,
  (SELECT count(DISTINCT c) FROM (
     SELECT country_code AS c FROM accounts_user WHERE is_active
     UNION SELECT country_code FROM institutions_institution WHERE is_active
   ) x WHERE c <> '')::bigint AS countries;
