-- +goose Up
-- A teacher's follow-up plan for a piece of assessed work (Edwin's marking workspace of 24 December 2026, section
-- 10): the learning gap in the teacher's words, what the learner studies, the days, how the teacher will know it
-- worked, and the words for the learner and the parent. The plan stores nothing a second time: each thing to study
-- is a study recommendation and the unseen task is an activity follow-up, and both name the plan they belong to.
-- A plan is kept as a draft until it is scheduled, and a cancelled plan is kept with who cancelled it and why.
CREATE TABLE activity_follow_up_plans (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    source_attempt_id bigint NOT NULL REFERENCES activity_attempts (id) ON DELETE CASCADE,
    learner_id bigint NOT NULL REFERENCES accounts_user (id) ON DELETE CASCADE,
    status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'scheduled', 'cancelled')),
    subtopic text NOT NULL DEFAULT '' CHECK (length(subtopic) <= 200),
    difficulty text NOT NULL DEFAULT '' CHECK (length(difficulty) <= 500),
    intervention text NOT NULL DEFAULT '' CHECK (length(intervention) <= 500),
    kinds text[] NOT NULL DEFAULT '{}',
    priority text NOT NULL DEFAULT 'normal' CHECK (priority IN ('low', 'normal', 'high')),
    compulsory boolean NOT NULL DEFAULT true,
    -- The resources chosen, by the reference each was offered under (item:…, exercise:…, squad:…, task:…).
    resources text[] NOT NULL DEFAULT '{}',
    starts_on date,
    due_on date,
    reassess_on date,
    retention_on date,
    success_criteria text[] NOT NULL DEFAULT '{}',
    learner_message text NOT NULL DEFAULT '' CHECK (length(learner_message) <= 1000),
    parent_guidance text NOT NULL DEFAULT '' CHECK (length(parent_guidance) <= 1000),
    notices text[] NOT NULL DEFAULT '{}',
    created_by bigint REFERENCES accounts_user (id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    scheduled_at timestamptz,
    cancelled_by bigint REFERENCES accounts_user (id) ON DELETE SET NULL,
    cancelled_at timestamptz,
    cancel_reason text NOT NULL DEFAULT '' CHECK (length(cancel_reason) <= 500)
);

-- One plan stands for a piece of work; cancelled ones are history.
CREATE UNIQUE INDEX activity_follow_up_plans_live ON activity_follow_up_plans (source_attempt_id) WHERE status <> 'cancelled';
CREATE INDEX activity_follow_up_plans_source ON activity_follow_up_plans (source_attempt_id);

ALTER TABLE activity_follow_ups ADD COLUMN plan_id bigint REFERENCES activity_follow_up_plans (id) ON DELETE SET NULL;
CREATE INDEX activity_follow_ups_plan ON activity_follow_ups (plan_id) WHERE plan_id IS NOT NULL;

ALTER TABLE study_recommendations ADD COLUMN follow_up_plan_id bigint REFERENCES activity_follow_up_plans (id) ON DELETE SET NULL;
CREATE INDEX study_recommendations_follow_up_plan ON study_recommendations (follow_up_plan_id) WHERE follow_up_plan_id IS NOT NULL;
-- Why a recommendation was withdrawn, where its teacher said: a follow-up is never cancelled without a reason.
ALTER TABLE study_recommendations ADD COLUMN withdrawn_reason text NOT NULL DEFAULT '' CHECK (length(withdrawn_reason) <= 500);

-- +goose Down
ALTER TABLE study_recommendations DROP COLUMN withdrawn_reason;
DROP INDEX study_recommendations_follow_up_plan;
ALTER TABLE study_recommendations DROP COLUMN follow_up_plan_id;
DROP INDEX activity_follow_ups_plan;
ALTER TABLE activity_follow_ups DROP COLUMN plan_id;
DROP TABLE activity_follow_up_plans;
