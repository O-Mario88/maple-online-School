-- +goose Up
-- Whether the teacher asked for this work's wording to be compared between the learners who hand it in. Only staff are
-- told. builder_config.plagiarism_check on older work was a switch nothing read, so it asks for nothing.
ALTER TABLE assessments_assessment ADD COLUMN originality_check boolean NOT NULL DEFAULT false;

-- +goose Down
ALTER TABLE assessments_assessment DROP COLUMN originality_check;
