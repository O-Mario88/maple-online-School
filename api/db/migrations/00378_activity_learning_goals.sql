-- +goose Up
-- The learner's activity page (Edwin's design of 24 December 2026) has a card, "What you'll learn", of a few short
-- lines in the teacher's own words ("Calculate total costs"). They are not the curriculum's outcomes, which the
-- activity is aligned to separately and which keep their official wording; an activity with no lines of its own
-- has an empty list.
ALTER TABLE learning_activities
    ADD COLUMN learning_goals text[] NOT NULL DEFAULT '{}' CHECK (cardinality(learning_goals) <= 6);

-- +goose Down
ALTER TABLE learning_activities DROP COLUMN learning_goals;
