-- Maple Command › Institutions & School Onboarding Pipeline.

-- name: SchoolPipeline :many
-- Every school on the page in the order of its number, as the design lists them: the pipeline, then any tenant
-- school with no pipeline row (shown as an active tenant, with its teachers and students counted from its memberships).
SELECT s.id, s.reference, s.name, s.city, s.country_code, s.teachers, s.students, s.stage, s.plan, s.renewal_on,
       s.owner, s.colour, s.last_activity_at
FROM (
  SELECT p.id, p.reference, p.name, p.city, p.country_code, p.teachers, p.students, p.stage, p.plan, p.renewal_on,
         COALESCE(NULLIF(o.full_name, ''), '—')::text AS owner, p.colour, p.last_activity_at,
         0 AS tenant, substring(p.reference FROM 4)::bigint AS number
  FROM command_school_pipeline p
  LEFT JOIN accounts_user o ON o.id = p.owner_id
  UNION ALL
  SELECT 0::bigint, ('tn-' || i.id)::text, i.name::text, ''::text, i.country_code::text,
         (SELECT count(*) FROM institutions_institutionmembership m
          WHERE m.institution_id = i.id AND m.status = 'active' AND m.role IN ('class_teacher', 'subject_teacher'))::integer,
         (SELECT count(*) FROM institutions_institutionmembership m
          WHERE m.institution_id = i.id AND m.status = 'active' AND m.role = 'student')::integer,
         'Active Tenant'::text, ''::text, NULL::date, '—'::text, i.primary_color::text,
         GREATEST(i.created_at, COALESCE((SELECT max(m.joined_at) FROM institutions_institutionmembership m
                                          WHERE m.institution_id = i.id), i.created_at))::timestamptz,
         1, i.id
  FROM institutions_institution i
  WHERE i.is_active AND NOT EXISTS (SELECT 1 FROM command_school_pipeline p WHERE p.institution_id = i.id)
) s
ORDER BY s.tenant, s.number;

-- name: TenantQuota :one
-- How many active tenants Maple can host; 0 until the quota is set.
SELECT COALESCE((SELECT seats FROM command_tenant_quota), 0)::integer;

-- name: SetTenantQuota :exec
INSERT INTO command_tenant_quota (seats) VALUES (@seats)
ON CONFLICT (only_row) DO UPDATE SET seats = EXCLUDED.seats, updated_at = now();

-- name: ActiveTenantCount :one
-- The seats in use: active tenants in the pipeline and tenant schools that have no pipeline row.
SELECT ((SELECT count(*) FROM command_school_pipeline WHERE stage = 'Active Tenant')
      + (SELECT count(*) FROM institutions_institution i
         WHERE i.is_active AND NOT EXISTS (SELECT 1 FROM command_school_pipeline p WHERE p.institution_id = i.id)))::integer;

-- name: LockPipelineSchool :one
SELECT id, reference, name, teachers, stage, plan, renewal_on
FROM command_school_pipeline
WHERE reference = @reference
FOR UPDATE;

-- name: MovePipelineSchool :exec
UPDATE command_school_pipeline
SET stage = @stage, plan = @plan, last_activity_at = now()
WHERE id = @id;

-- name: AddStageEvent :exec
INSERT INTO command_school_stage_events (pipeline_id, stage, by_user_id, at)
VALUES (@pipeline_id, @stage, sqlc.narg(by_user_id), @at);

-- name: StageEventsSince :many
-- How many schools reached each stage since a moment (this quarter's funnel).
SELECT stage, count(*)::bigint AS schools
FROM command_school_stage_events
WHERE at >= @since
GROUP BY stage;

-- name: LockPipelineNumbers :exec
SELECT pg_advisory_xact_lock(hashtextextended('command-school-pipeline', 0));

-- name: NextPipelineNumber :one
SELECT (COALESCE(max(substring(reference FROM 4)::bigint), 0) + 1)::bigint
FROM command_school_pipeline;

-- name: AddPipelineSchool :one
INSERT INTO command_school_pipeline (reference, name, city, country_code, contact_email, teachers, students, stage,
                                     plan, renewal_on, owner_id, colour, last_activity_at)
VALUES (@reference, @name, @city, @country_code, @contact_email, @teachers, @students, @stage, @plan,
        sqlc.narg(renewal_on), sqlc.narg(owner_id), @colour, @last_activity_at)
RETURNING id;

-- name: DeletePipelineSchools :exec
-- The seeder's: removes its own sample schools before storing them again.
DELETE FROM command_school_pipeline WHERE reference = ANY(@refs::text[]);
