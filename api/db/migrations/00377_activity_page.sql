-- +goose Up
-- The learner's activity page (Edwin's design of 24 December 2026) draws an activity's situation as a table, takes
-- the first answer in four steps (Understand, Plan, Solve, Reflect) and asks the second part as questions of its own
-- beside the condition that changed. The activity holds the table, a picture for the page's head and the second
-- part's questions; the learner's work holds the steps as they were written and the answer to each question. The
-- text columns beside them (understanding, plan, response, second_response) stay: the server writes the same work
-- into them in words, so the teacher's marking page, the kept hand-ins and the events read what they always read.
ALTER TABLE learning_activities
    ADD COLUMN situation_table jsonb CHECK (situation_table IS NULL OR jsonb_typeof(situation_table) = 'object'),
    ADD COLUMN hero_picture text NOT NULL DEFAULT '' CHECK (length(hero_picture) <= 300),
    ADD COLUMN second_part_detail jsonb CHECK (second_part_detail IS NULL OR jsonb_typeof(second_part_detail) = 'object'),
    -- Questions belong to a second part.
    ADD CONSTRAINT learning_activities_second_part_detail CHECK (second_part_detail IS NULL OR second_part_prompt <> '');

ALTER TABLE activity_attempts
    ADD COLUMN work jsonb CHECK (work IS NULL OR jsonb_typeof(work) = 'object'),
    ADD COLUMN second_answers jsonb CHECK (second_answers IS NULL OR jsonb_typeof(second_answers) = 'array');

-- Each hand-in keeps the steps as they were handed in, beside the text it already keeps (00367).
ALTER TABLE activity_submissions
    ADD COLUMN work jsonb CHECK (work IS NULL OR jsonb_typeof(work) = 'object');

-- +goose Down
ALTER TABLE activity_submissions DROP COLUMN work;
ALTER TABLE activity_attempts DROP COLUMN second_answers, DROP COLUMN work;
ALTER TABLE learning_activities DROP COLUMN second_part_detail, DROP COLUMN hero_picture, DROP COLUMN situation_table;
