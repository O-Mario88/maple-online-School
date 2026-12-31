-- +goose Up
-- The learning framework's steps in an assignment (docs/learning-framework.md): the learner's own understanding and
-- plan beside their solution, and their look back once it is marked. The teacher sets the support on the work itself
-- (builder_config.guidance); guidance here is what this learner's work began with, and stays when the teacher changes
-- it later. Work that asks for no steps leaves all four as they are.
ALTER TABLE learner_assignment_briefs
    ADD COLUMN guidance      jsonb,
    ADD COLUMN understanding text NOT NULL DEFAULT '',
    ADD COLUMN plan          text NOT NULL DEFAULT '',
    ADD COLUMN reflection    text NOT NULL DEFAULT '';

-- +goose Down
ALTER TABLE learner_assignment_briefs DROP COLUMN reflection, DROP COLUMN plan, DROP COLUMN understanding, DROP COLUMN guidance;
