-- +goose Up
-- An activity may carry a second part: a changed condition the learner meets only after their first answer is
-- handed in (docs/learning-framework.md, section 4, step 6). The activity holds what the second part asks and the
-- teacher's notes on it, the rubric marks which criteria assess it, and the learner's work holds their answer to it
-- and when they handed it in. The first answer is untouched: it is kept with each hand-in (00367).
ALTER TABLE learning_activities
    ADD COLUMN second_part_prompt text NOT NULL DEFAULT '' CHECK (length(second_part_prompt) <= 2000),
    ADD COLUMN second_part_notes text NOT NULL DEFAULT '' CHECK (length(second_part_notes) <= 2000),
    ADD CONSTRAINT learning_activities_second_part_kind CHECK (second_part_prompt = '' OR kind IN ('integration', 'practical')),
    ADD CONSTRAINT learning_activities_second_part_notes CHECK (second_part_notes = '' OR second_part_prompt <> '');

ALTER TABLE assessment_rubric_criteria ADD COLUMN second_part boolean NOT NULL DEFAULT false;

ALTER TABLE activity_attempts
    ADD COLUMN second_response text NOT NULL DEFAULT '' CHECK (length(second_response) <= 8000),
    ADD COLUMN second_submitted_at timestamptz,
    -- The second part is handed in only after the first answer.
    ADD CONSTRAINT activity_attempts_second_after_first CHECK (second_submitted_at IS NULL OR submissions >= 1);

-- +goose Down
ALTER TABLE activity_attempts DROP COLUMN second_submitted_at, DROP COLUMN second_response;
ALTER TABLE assessment_rubric_criteria DROP COLUMN second_part;
ALTER TABLE learning_activities DROP COLUMN second_part_notes, DROP COLUMN second_part_prompt;
