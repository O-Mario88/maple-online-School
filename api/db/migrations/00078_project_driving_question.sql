-- +goose Up
-- A project's driving question (docs/curriculum-ncdc.md section 10, N4b): the open question the Guidelines on
-- Project-Based Learning (2024, pp. 7–9) put first among their seven standards. Learners and teams see it first;
-- an empty one means the teacher has not written it yet, which the builder's standards panel points out.
ALTER TABLE project_briefs ADD COLUMN driving_question text NOT NULL DEFAULT '' CHECK (length(driving_question) <= 300);

-- +goose Down
ALTER TABLE project_briefs DROP COLUMN driving_question;
