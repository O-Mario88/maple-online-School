-- +goose Up
-- A school inviting a learner who already has a Maple account (audit A78). They join when they say yes and, under 18,
-- when a parent does too: one linked to them on Maple, or by a private link sent to the guardian who approved their
-- account. Nothing about them changes until then. status is open until it is settled; one past expires_at is dead.
CREATE TABLE learner_invitations (
    id                bigint      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    school_id         bigint      NOT NULL REFERENCES institutions_institution(id) ON DELETE CASCADE,
    learner_id        bigint      NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    stream_id         bigint      REFERENCES classes_class(id) ON DELETE SET NULL,
    message           text        NOT NULL DEFAULT '' CHECK (length(message) <= 1000),
    needs_parent      boolean     NOT NULL,
    guardian_email    text        NOT NULL DEFAULT '',
    guardian_token    bytea       UNIQUE CHECK (octet_length(guardian_token) = 32),
    invited_by        bigint      REFERENCES accounts_user(id) ON DELETE SET NULL,
    invited_at        timestamptz NOT NULL DEFAULT now(),
    expires_at        timestamptz NOT NULL,
    learner_agreed_at timestamptz,
    parent_agreed_at  timestamptz,
    parent_id         bigint      REFERENCES accounts_user(id) ON DELETE SET NULL,
    status            text        NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'joined', 'declined', 'expired')),
    settled_at        timestamptz
);
CREATE UNIQUE INDEX learner_invitations_open ON learner_invitations (school_id, learner_id) WHERE status = 'open';
CREATE INDEX learner_invitations_learner ON learner_invitations (learner_id);
CREATE INDEX learner_invitations_stream ON learner_invitations (stream_id) WHERE stream_id IS NOT NULL;
CREATE INDEX learner_invitations_invited_by ON learner_invitations (invited_by) WHERE invited_by IS NOT NULL;
CREATE INDEX learner_invitations_parent ON learner_invitations (parent_id) WHERE parent_id IS NOT NULL;

-- +goose Down
DROP TABLE learner_invitations;
