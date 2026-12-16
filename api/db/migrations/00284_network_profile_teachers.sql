-- +goose Up
-- How many teachers a listed school published for its School Network profile's highlights (0 = not published).
ALTER TABLE network_profiles ADD COLUMN teachers integer NOT NULL DEFAULT 0 CHECK (teachers >= 0);

-- +goose Down
ALTER TABLE network_profiles DROP COLUMN teachers;
