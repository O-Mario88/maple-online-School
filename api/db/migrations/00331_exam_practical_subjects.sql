-- +goose Up
-- School Connect's Subjects step (Edwin's mockup 08, approved 19 Dec 2026): which of a sitting's subjects have a
-- practical paper, as Maple verified it against the board's notice, and which practicals a centre can run for the
-- sitting. A candidate can't take a subject whose practical their centre can't run.
ALTER TABLE national_exam_requirements
    ADD COLUMN practical_subjects text[] NOT NULL DEFAULT '{}';
ALTER TABLE exam_centre_offers
    ADD COLUMN practical_subjects text[] NOT NULL DEFAULT '{}';

-- +goose Down
ALTER TABLE exam_centre_offers DROP COLUMN practical_subjects;
ALTER TABLE national_exam_requirements DROP COLUMN practical_subjects;
