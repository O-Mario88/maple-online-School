-- +goose Up
-- The live class a squad was made from: its lesson is the squad's main discussion. Squads from a class are made once.
ALTER TABLE study_squads ADD COLUMN session_id bigint REFERENCES live_sessions_livesession(id) ON DELETE SET NULL;
CREATE INDEX study_squads_session ON study_squads (session_id) WHERE session_id IS NOT NULL;

-- +goose Down
DROP INDEX study_squads_session;
ALTER TABLE study_squads DROP COLUMN session_id;
