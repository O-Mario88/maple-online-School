-- +goose Up
-- Extends learner_assignment_briefs to store the full structured workspace ("Designing a school garden")
-- and feedback ("Forces in motion") records linked directly to assessments_assessment.
ALTER TABLE learner_assignment_briefs
    ADD COLUMN IF NOT EXISTS assessment_id        BIGINT NULL REFERENCES assessments_assessment(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS diagram_asset        TEXT NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS graph_asset          TEXT NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS competency_tag       TEXT NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS steps_json           JSONB NOT NULL DEFAULT '[]'::jsonb,
    ADD COLUMN IF NOT EXISTS checklist_json       JSONB NOT NULL DEFAULT '[]'::jsonb,
    ADD COLUMN IF NOT EXISTS files_json           JSONB NOT NULL DEFAULT '[]'::jsonb,
    ADD COLUMN IF NOT EXISTS final_answer         TEXT NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS weight_label         TEXT NOT NULL DEFAULT '10%',
    ADD COLUMN IF NOT EXISTS code_draft           TEXT NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS race_max_per_criterion INT NOT NULL DEFAULT 5,
    ADD COLUMN IF NOT EXISTS score_obtained       INT NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS score_max            INT NOT NULL DEFAULT 20,
    ADD COLUMN IF NOT EXISTS cbc_level            TEXT NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS teacher_country      TEXT NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS teacher_verified     BOOLEAN NOT NULL DEFAULT true,
    ADD COLUMN IF NOT EXISTS video_title          TEXT NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS video_subtitle       TEXT NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS next_steps_summary   TEXT NOT NULL DEFAULT '';

CREATE INDEX IF NOT EXISTS idx_learner_assignment_briefs_assessment
    ON learner_assignment_briefs (learner_user_id, assessment_id)
    WHERE assessment_id IS NOT NULL;

-- +goose Down
DROP INDEX IF EXISTS idx_learner_assignment_briefs_assessment;
ALTER TABLE learner_assignment_briefs
    DROP COLUMN IF EXISTS next_steps_summary,
    DROP COLUMN IF EXISTS video_subtitle,
    DROP COLUMN IF EXISTS video_title,
    DROP COLUMN IF EXISTS teacher_verified,
    DROP COLUMN IF EXISTS teacher_country,
    DROP COLUMN IF EXISTS cbc_level,
    DROP COLUMN IF EXISTS score_max,
    DROP COLUMN IF EXISTS score_obtained,
    DROP COLUMN IF EXISTS race_max_per_criterion,
    DROP COLUMN IF EXISTS code_draft,
    DROP COLUMN IF EXISTS weight_label,
    DROP COLUMN IF EXISTS final_answer,
    DROP COLUMN IF EXISTS files_json,
    DROP COLUMN IF EXISTS checklist_json,
    DROP COLUMN IF EXISTS steps_json,
    DROP COLUMN IF EXISTS competency_tag,
    DROP COLUMN IF EXISTS graph_asset,
    DROP COLUMN IF EXISTS diagram_asset,
    DROP COLUMN IF EXISTS assessment_id;
