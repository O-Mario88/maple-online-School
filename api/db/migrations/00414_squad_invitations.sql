-- +goose Up
-- A teacher may ask a learner of the class into a squad instead of placing them there (audit of 24 December 2026,
-- S02). The invitation says what the squad is for and what the learner can do instead; saying no costs nothing. One
-- invitation to a squad is open for a learner at a time, and none outlives its date.
CREATE TABLE study_squad_invitations (
    id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    squad_id    bigint NOT NULL REFERENCES study_squads(id) ON DELETE CASCADE,
    learner_id  bigint NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    purpose     text NOT NULL CHECK (length(purpose) BETWEEN 1 AND 500),
    alternative text NOT NULL CHECK (length(alternative) BETWEEN 1 AND 500),
    respond_by  date NOT NULL,
    status      text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'accepted', 'declined', 'withdrawn')),
    invited_by  bigint REFERENCES accounts_user(id) ON DELETE SET NULL,
    invited_at  timestamptz NOT NULL DEFAULT now(),
    answered_at timestamptz
);
CREATE UNIQUE INDEX study_squad_invitations_open ON study_squad_invitations (squad_id, learner_id) WHERE status = 'open';
CREATE INDEX study_squad_invitations_squad ON study_squad_invitations (squad_id, invited_at DESC);
CREATE INDEX study_squad_invitations_learner ON study_squad_invitations (learner_id, respond_by);
CREATE INDEX study_squad_invitations_by ON study_squad_invitations (invited_by) WHERE invited_by IS NOT NULL;

-- A learner who joined by themselves or said yes to an invitation may leave; one the teacher placed may not. Everyone
-- in a squad today counts as placed, since how they came is not known.
ALTER TABLE study_squad_members ADD COLUMN optional boolean NOT NULL DEFAULT false;

-- +goose Down
ALTER TABLE study_squad_members DROP COLUMN optional;
DROP TABLE study_squad_invitations;
