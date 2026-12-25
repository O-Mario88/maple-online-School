-- +goose Up
-- A class's study squad is made by the class's teacher, for the one subject the class teaches (Edwin, 24 December
-- 2026: "class squad is created by the teacher and each group should be for a specific subject not all or random
-- subject"). The squad already names its class and its subject; this keeps who made it. It is null for the squads
-- stored before a teacher could make one.
ALTER TABLE study_squads ADD COLUMN created_by bigint REFERENCES accounts_user(id) ON DELETE SET NULL;

-- +goose Down
ALTER TABLE study_squads DROP COLUMN created_by;
