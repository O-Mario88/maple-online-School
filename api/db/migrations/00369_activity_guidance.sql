-- +goose Up
-- The learning framework and an activity's guidance (docs/learning-framework.md, section 4, steps 4 and 5).
--
-- A framework version names the four steps a learner works through. Maple's first is Understand, Plan, Solve and
-- Reflect; a school may later hold its own (institution_id). A published version is never edited: a change is a
-- new version.
CREATE TABLE learning_frameworks (
    id               bigserial   PRIMARY KEY,
    key              text        NOT NULL CHECK (key ~ '^[a-z][a-z0-9-]{1,39}$'),
    version          integer     NOT NULL CHECK (version >= 1),
    locale           text        NOT NULL DEFAULT 'en',
    institution_id   bigint      REFERENCES institutions_institution(id) ON DELETE CASCADE,
    understand_label text        NOT NULL,
    plan_label       text        NOT NULL,
    solve_label      text        NOT NULL,
    reflect_label    text        NOT NULL,
    default_mode     text        NOT NULL DEFAULT 'guided' CHECK (default_mode IN ('guided', 'independent', 'exam')),
    status           text        NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'reviewed', 'published', 'retired')),
    reviewed_by      bigint      REFERENCES accounts_user(id) ON DELETE SET NULL,
    published_at     timestamptz
);
CREATE UNIQUE INDEX learning_frameworks_version ON learning_frameworks (coalesce(institution_id, 0), key, locale, version);
CREATE INDEX learning_frameworks_institution ON learning_frameworks (institution_id) WHERE institution_id IS NOT NULL;

INSERT INTO learning_frameworks (key, version, understand_label, plan_label, solve_label, reflect_label, status, published_at)
VALUES ('maple-think', 1, 'Understand', 'Plan', 'Solve', 'Reflect', 'published', now());

-- An activity's guidance: how much support the work has and, for guided work, a prompt for each step. Published in
-- versions and never changed, so the guidance a learner started with can always be shown again.
--   guided:      prompts are shown and the learner may open their notes.
--   independent: no prompts; evidence from it counts as independent work.
--   exam:        no prompts and no notes.
CREATE TABLE activity_guidance (
    id                bigserial   PRIMARY KEY,
    activity_id       bigint      NOT NULL REFERENCES learning_activities(id) ON DELETE CASCADE,
    version           integer     NOT NULL CHECK (version >= 1),
    framework_id      bigint      NOT NULL REFERENCES learning_frameworks(id),
    mode              text        NOT NULL CHECK (mode IN ('guided', 'independent', 'exam')),
    understand_prompt text        NOT NULL DEFAULT '' CHECK (length(understand_prompt) <= 300),
    plan_prompt       text        NOT NULL DEFAULT '' CHECK (length(plan_prompt) <= 300),
    solve_prompt      text        NOT NULL DEFAULT '' CHECK (length(solve_prompt) <= 300),
    reflect_prompt    text        NOT NULL DEFAULT '' CHECK (length(reflect_prompt) <= 300),
    playbook_allowed  boolean     NOT NULL DEFAULT true,
    published_by      bigint      REFERENCES accounts_user(id) ON DELETE SET NULL,
    published_at      timestamptz NOT NULL DEFAULT now(),
    UNIQUE (activity_id, version),
    CHECK (mode = 'guided' OR (understand_prompt = '' AND plan_prompt = '' AND solve_prompt = '' AND reflect_prompt = '')),
    CHECK (mode <> 'exam' OR NOT playbook_allowed)
);

-- Work is pinned to the guidance in force when the learner started it. Work started before the activity had any
-- has none, and keeps none. understanding is the learner's answer to the Understand step, beside plan and response.
ALTER TABLE activity_attempts
    ADD COLUMN guidance_id   bigint REFERENCES activity_guidance(id) ON DELETE SET NULL,
    ADD COLUMN understanding text   NOT NULL DEFAULT '' CHECK (length(understanding) <= 4000);
ALTER TABLE activity_submissions ADD COLUMN understanding text NOT NULL DEFAULT '';
CREATE INDEX activity_attempts_guidance ON activity_attempts (guidance_id) WHERE guidance_id IS NOT NULL;

-- +goose Down
DROP INDEX activity_attempts_guidance;
ALTER TABLE activity_submissions DROP COLUMN understanding;
ALTER TABLE activity_attempts DROP COLUMN understanding, DROP COLUMN guidance_id;
DROP TABLE activity_guidance;
DROP TABLE learning_frameworks;
