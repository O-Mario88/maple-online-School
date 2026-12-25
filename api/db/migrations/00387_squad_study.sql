-- +goose Up
-- What a teacher gives a study squad to study from (Edwin's Study Squad Management specification of 24 December
-- 2026: "Assign books, videos, previous lessons and past papers"). ref_key names it (item:, lesson: or paper:) and it
-- is read from where it lives each time, so what leaves the library leaves the squad. A row with no given_at is a
-- file named in words alone, from before this.
ALTER TABLE study_squad_resources
    ADD COLUMN given_by bigint REFERENCES accounts_user(id) ON DELETE SET NULL,
    ADD COLUMN given_at timestamptz;
CREATE INDEX study_squad_resources_given_by ON study_squad_resources (given_by) WHERE given_by IS NOT NULL;

-- +goose Down
ALTER TABLE study_squad_resources DROP COLUMN given_at, DROP COLUMN given_by;
