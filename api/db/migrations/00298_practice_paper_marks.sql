-- +goose Up
-- A practice paper's full marks, as the exam sets them (UCE Mathematics Paper 1 is out of 100), where its
-- questions don't add up to them; empty leaves one mark a question.
ALTER TABLE practice_papers ADD COLUMN total_marks integer CHECK (total_marks IS NULL OR total_marks >= 1);

-- +goose Down
ALTER TABLE practice_papers DROP COLUMN total_marks;
