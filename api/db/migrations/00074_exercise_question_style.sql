-- +goose Up
-- Each exercise question says whether it is a foundation question (knowledge and skills, such as a calculation) or
-- an applied one: Maple's competency-based question, which works from a real-life situation and asks the learner to
-- calculate, interpret and apply (docs/curriculum-ncdc.md). Both are kept, and a teacher balances them. Every
-- question written before this is a foundation question.
ALTER TABLE exercise_questions ADD COLUMN style text NOT NULL DEFAULT 'foundation' CHECK (style IN ('foundation', 'applied'));

-- +goose Down
ALTER TABLE exercise_questions DROP COLUMN style;
