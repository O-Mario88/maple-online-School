-- +goose Up
-- The operational layer (internal/ops; docs/audits/maple-platform-quality/18-operational-ai.md): what Maple
-- works out for teachers, school leaders, counselors and parents, kept in its own schema apart from the
-- learning tables. Students never see any of it. A tenant is a school (institutions_institution).
CREATE SCHEMA ops;

-- A learner's current struggling-student risk at one school: a deterministic 0-100 score, its tier, and
-- the drivers it came from (each input and the points it added). One row per learner per school.
CREATE TABLE ops.student_risk_snapshots (
    id              bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    tenant_id       bigint      NOT NULL REFERENCES institutions_institution(id) ON DELETE CASCADE,
    student_id      bigint      NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    risk_score      smallint    NOT NULL CHECK (risk_score BETWEEN 0 AND 100),
    risk_tier       text        NOT NULL CHECK (risk_tier IN ('low', 'watch', 'high', 'critical')),
    drivers_json    jsonb       NOT NULL,
    status          text        NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'acknowledged', 'resolved')),
    status_by       bigint      REFERENCES accounts_user(id) ON DELETE SET NULL,
    status_at       timestamptz,
    computed_at     timestamptz NOT NULL,
    UNIQUE (tenant_id, student_id)
);
CREATE INDEX student_risk_snapshots_tier ON ops.student_risk_snapshots (tenant_id, risk_score DESC);

-- Suggestions for a person to accept or dismiss (remedial sets for teachers, tutors for parents).
CREATE TABLE ops.recommendations (
    id             bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    tenant_id      bigint      NOT NULL REFERENCES institutions_institution(id) ON DELETE CASCADE,
    target_role    text        NOT NULL CHECK (target_role IN ('teacher', 'school_admin', 'counselor', 'parent')),
    target_user_id bigint      NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    rec_type       text        NOT NULL CHECK (rec_type IN ('remedial_set', 'marketplace_tutor', 'intervention')),
    payload_json   jsonb       NOT NULL,
    status         text        NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'dismissed')),
    created_at     timestamptz NOT NULL DEFAULT now()
);

-- Reports from verified metrics; any narrative is drafted from them and reviewed by a person.
CREATE TABLE ops.intelligence_reports (
    id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    tenant_id    bigint      NOT NULL REFERENCES institutions_institution(id) ON DELETE CASCADE,
    report_type  text        NOT NULL CHECK (report_type IN ('weekly_school_brief', 'class_digest', 'career_dossier')),
    subject_id   bigint,
    metrics_json jsonb       NOT NULL,
    narrative_md text        NOT NULL DEFAULT '',
    reviewed_by  bigint      REFERENCES accounts_user(id) ON DELETE SET NULL,
    created_at   timestamptz NOT NULL DEFAULT now()
);

-- Every LLM call, for cost governance and quotas.
CREATE TABLE ops.ai_usage_ledger (
    id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    tenant_id     bigint      NOT NULL REFERENCES institutions_institution(id) ON DELETE CASCADE,
    actor_id      bigint      REFERENCES accounts_user(id) ON DELETE SET NULL,
    workflow_type text        NOT NULL,
    model_used    text        NOT NULL,
    input_tokens  integer     NOT NULL CHECK (input_tokens >= 0),
    output_tokens integer     NOT NULL CHECK (output_tokens >= 0),
    created_at    timestamptz NOT NULL DEFAULT now()
);

-- +goose Down
DROP SCHEMA ops CASCADE;
