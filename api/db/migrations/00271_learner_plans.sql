-- +goose Up
-- A learner's own Personalized Learning Plan (internal/learnerplan, /learn/plan): the goal, target, length and
-- learning style they chose from what Maple offers (site_content 'learner-plan'), this week's focus, their
-- milestones and study sessions, and the subjects they added. The plan's week counts from started_on.
-- subjects_before is each subject's progress made before Maple kept the learner's records, with the topic
-- the plan has them on next ([{name, progress, next}]); the learner doesn't edit it.
CREATE TABLE learner_plans (
    account_id      bigint      PRIMARY KEY REFERENCES accounts_user(id) ON DELETE CASCADE,
    state           jsonb       NOT NULL,
    started_on      date        NOT NULL DEFAULT CURRENT_DATE,
    subjects_before jsonb       NOT NULL DEFAULT '[]',
    updated_at      timestamptz NOT NULL DEFAULT now()
);

-- +goose Down
DROP TABLE learner_plans;
