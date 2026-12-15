-- +goose Up
-- Teacher workspaces (docs/command-missing-destinations.md, Edwin 15 Dec 2026): a class space or Learners cohort
-- made in the teacher's personal workspace is marked personal. One tied to neither a school class nor personal is
-- "unsorted": an independent teacher's is personal, a one-school teacher's is that school's, and a teacher at
-- several schools sees it in every workspace until they move it (internal/teacherscope).
ALTER TABLE teacher_class_spaces ADD COLUMN personal boolean NOT NULL DEFAULT false;
ALTER TABLE teacher_class_spaces ADD CONSTRAINT teacher_class_spaces_personal_has_no_class CHECK (NOT personal OR class_id IS NULL);
ALTER TABLE teacher_cohorts ADD COLUMN personal boolean NOT NULL DEFAULT false;
ALTER TABLE teacher_cohorts ADD CONSTRAINT teacher_cohorts_personal_has_no_class CHECK (NOT personal OR class_id IS NULL);

-- +goose Down
ALTER TABLE teacher_cohorts DROP CONSTRAINT teacher_cohorts_personal_has_no_class;
ALTER TABLE teacher_cohorts DROP COLUMN personal;
ALTER TABLE teacher_class_spaces DROP CONSTRAINT teacher_class_spaces_personal_has_no_class;
ALTER TABLE teacher_class_spaces DROP COLUMN personal;
