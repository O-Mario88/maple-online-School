-- +goose Up
-- A past paper is sat as practice, where each question's solution opens as it is answered, or as a timed mock
-- (docs/learning-framework.md): the paper's own minutes on the server's clock, with every solution and mark kept back
-- until it is submitted or its time is up. Attempts made before are practice.
ALTER TABLE practice_attempts
    ADD COLUMN mode    text NOT NULL DEFAULT 'practice' CHECK (mode IN ('practice', 'mock')),
    ADD COLUMN ends_at timestamptz,
    ADD CONSTRAINT practice_attempts_mock_clock CHECK ((mode = 'mock') = (ends_at IS NOT NULL));

-- +goose Down
ALTER TABLE practice_attempts DROP CONSTRAINT practice_attempts_mock_clock, DROP COLUMN ends_at, DROP COLUMN mode;
