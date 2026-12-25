-- +goose Up
-- The teacher's activity form (Edwin's specification of 24 December 2026) writes an activity's guidance as a teacher
-- thinks of it: several prompts for each of the four steps, the steps that need a response, the strategies and
-- checks offered, a prompt for each task and the question asked once the work is marked. detail holds those for a
-- version of guidance; the prompt columns stay for guidance written without it.
--
-- Two levels of support join the three:
--   light:      the prompts stay folded until the learner opens them.
--   structured: the prompts are shown, and the steps the teacher marked need a response before hand-in.
-- Both are supported work, so neither counts as independent.
ALTER TABLE activity_guidance
    DROP CONSTRAINT activity_guidance_mode_check,
    DROP CONSTRAINT activity_guidance_check,
    ADD CONSTRAINT activity_guidance_mode_check CHECK (mode IN ('guided', 'light', 'structured', 'independent', 'exam')),
    ADD CONSTRAINT activity_guidance_prompts CHECK (mode IN ('guided', 'light', 'structured')
        OR (understand_prompt = '' AND plan_prompt = '' AND solve_prompt = '' AND reflect_prompt = '')),
    ADD COLUMN detail jsonb CHECK (detail IS NULL OR jsonb_typeof(detail) = 'object');

-- The guidance as the form last held it. A draft activity has nothing published, and a teacher who tries a level of
-- support without prompts keeps the prompts they wrote. Only staff read it; publishing the activity publishes it.
ALTER TABLE learning_activities
    ADD COLUMN guidance_draft jsonb CHECK (guidance_draft IS NULL OR jsonb_typeof(guidance_draft) = 'object');

-- +goose Down
ALTER TABLE learning_activities DROP COLUMN guidance_draft;
ALTER TABLE activity_guidance DROP CONSTRAINT activity_guidance_prompts, DROP CONSTRAINT activity_guidance_mode_check, DROP COLUMN detail;
UPDATE activity_guidance SET mode = 'guided' WHERE mode IN ('light', 'structured');
ALTER TABLE activity_guidance
    ADD CONSTRAINT activity_guidance_mode_check CHECK (mode IN ('guided', 'independent', 'exam')),
    ADD CONSTRAINT activity_guidance_check CHECK (mode = 'guided'
        OR (understand_prompt = '' AND plan_prompt = '' AND solve_prompt = '' AND reflect_prompt = ''));
