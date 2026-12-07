-- +goose Up
-- Maple teaches Primary 4 to Senior 6 (docs/curriculum-ncdc.md, phase N1). Nursery (Baby, Middle and Top Class) and
-- P1–P3, which follow NCDC's early childhood and thematic curricula, are no longer offered: they leave the programme,
-- the set-up and the classes a school can open. The rows stay, so a class or record made before this keeps its class
-- level; nothing new can be made on one.
ALTER TABLE curriculum_classlevel ADD COLUMN offered boolean NOT NULL DEFAULT true;

UPDATE curriculum_classlevel SET offered = false WHERE internal_canonical_grade < 4;

-- +goose Down
ALTER TABLE curriculum_classlevel DROP COLUMN offered;
