-- +goose Up
-- A school closes a term once it is over (audit A70): its marks, registers and remarks stay as they are from then on.
-- A published report card is still corrected with a reason, which signs a new edition of it.
ALTER TABLE scheduling_academicterm
    ADD COLUMN closed_at timestamptz,
    ADD COLUMN closed_by bigint REFERENCES accounts_user(id) ON DELETE SET NULL;
CREATE INDEX scheduling_academicterm_closed_by ON scheduling_academicterm (closed_by) WHERE closed_by IS NOT NULL;

-- +goose Down
ALTER TABLE scheduling_academicterm DROP COLUMN closed_by, DROP COLUMN closed_at;
