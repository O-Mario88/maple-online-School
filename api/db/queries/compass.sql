-- A learner's own Career Compass (internal/compass). The directory is site_content 'career-compass'.

-- name: LearnerCompass :one
SELECT state FROM learner_compass WHERE account_id = $1;

-- name: SaveLearnerCompass :exec
INSERT INTO learner_compass (account_id, state) VALUES ($1, $2)
ON CONFLICT (account_id) DO UPDATE SET state = EXCLUDED.state, updated_at = now();

-- name: StartLearnerCompass :exec
INSERT INTO learner_compass (account_id, state) VALUES ($1, '{}') ON CONFLICT (account_id) DO NOTHING;

-- name: LearnerCompassForUpdate :one
SELECT state FROM learner_compass WHERE account_id = $1 FOR UPDATE;
