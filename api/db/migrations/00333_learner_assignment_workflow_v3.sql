-- +goose Up
-- Extends learner assignment briefs, feedback items, and learner projects to back the full
-- 16-screen responsive Maple Assignments workflow (hub, instructions, text/code/files/scanner/viva,
-- submit review & receipt, marked feedback, annotated work, voice/video, remedial practice & results).

ALTER TABLE learner_assignment_briefs
    ADD COLUMN IF NOT EXISTS code_language        TEXT NOT NULL DEFAULT 'Python 3',
    ADD COLUMN IF NOT EXISTS code_filename        TEXT NOT NULL DEFAULT 'main.py',
    ADD COLUMN IF NOT EXISTS expected_output      TEXT NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS expected_output_hint TEXT NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS scenario_tasks_json  JSONB NOT NULL DEFAULT '[]'::jsonb,
    ADD COLUMN IF NOT EXISTS competency_tags      TEXT[] NOT NULL DEFAULT ARRAY['Application', 'Problem solving']::text[],
    ADD COLUMN IF NOT EXISTS receipt_code         TEXT NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS submitted_at_label   TEXT NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS correction_formula   TEXT NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS revisit_skill        TEXT NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS practice_result_json JSONB;

ALTER TABLE learner_assignment_feedback_items
    ADD COLUMN IF NOT EXISTS explanation          TEXT NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS skill_group          TEXT NOT NULL DEFAULT '';

ALTER TABLE learner_projects
    ADD COLUMN IF NOT EXISTS team_label           TEXT NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS milestones_done      INT NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS milestones_total     INT NOT NULL DEFAULT 4;

-- +goose Down
ALTER TABLE learner_projects
    DROP COLUMN IF EXISTS milestones_total,
    DROP COLUMN IF EXISTS milestones_done,
    DROP COLUMN IF EXISTS team_label;

ALTER TABLE learner_assignment_feedback_items
    DROP COLUMN IF EXISTS skill_group,
    DROP COLUMN IF EXISTS explanation;

ALTER TABLE learner_assignment_briefs
    DROP COLUMN IF EXISTS practice_result_json,
    DROP COLUMN IF EXISTS revisit_skill,
    DROP COLUMN IF EXISTS correction_formula,
    DROP COLUMN IF EXISTS submitted_at_label,
    DROP COLUMN IF EXISTS receipt_code,
    DROP COLUMN IF EXISTS competency_tags,
    DROP COLUMN IF EXISTS scenario_tasks_json,
    DROP COLUMN IF EXISTS expected_output_hint,
    DROP COLUMN IF EXISTS expected_output,
    DROP COLUMN IF EXISTS code_filename,
    DROP COLUMN IF EXISTS code_language;
