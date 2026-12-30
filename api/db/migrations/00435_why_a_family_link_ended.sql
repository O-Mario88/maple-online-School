-- +goose Up
-- Why a school ended a parent's link to a learner (audit A73). The school keeps it; the parent is told only that the
-- school ended the link.
ALTER TABLE family_link_decisions ADD COLUMN reason text NOT NULL DEFAULT '' CHECK (length(reason) <= 1000);

-- +goose Down
ALTER TABLE family_link_decisions DROP COLUMN reason;
