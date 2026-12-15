-- +goose Up
-- Signing in without typing a password.
--
-- qr_sign_ins: a shared computer shows a short code (MPL-XXXX) for 90 seconds; a signed-in phone approves it, and the
-- computer, asking with a secret only it holds (kept as a hash), receives that user's tokens once.
CREATE TABLE qr_sign_ins (
    id          bigserial PRIMARY KEY,
    code        text        NOT NULL CHECK (code ~ '^MPL-[A-Z2-9]{4}$'),
    poll_hash   bytea       NOT NULL UNIQUE CHECK (octet_length(poll_hash) = 32),
    created_at  timestamptz NOT NULL DEFAULT now(),
    expires_at  timestamptz NOT NULL,
    approved_by bigint      REFERENCES accounts_user(id) ON DELETE CASCADE,
    approved_at timestamptz,
    consumed_at timestamptz,
    CHECK (expires_at > created_at),
    CHECK ((approved_by IS NULL) = (approved_at IS NULL))
);
-- A code is unique among those not yet used, so a phone approves exactly one computer.
CREATE UNIQUE INDEX qr_sign_ins_open_code_idx ON qr_sign_ins (code) WHERE consumed_at IS NULL;
CREATE INDEX qr_sign_ins_expires_idx ON qr_sign_ins (expires_at);

-- learner_badges: a school prints a learner a badge whose QR holds a 12-character code; with the 4-digit PIN on the
-- badge's back it signs only that learner in. Only hashes are kept, a new badge replaces the old one, staff can take
-- one away, and five wrong PINs rest the badge for 15 minutes.
CREATE TABLE learner_badges (
    id             bigserial PRIMARY KEY,
    learner_id     bigint      NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    institution_id bigint      NOT NULL REFERENCES institutions_institution(id) ON DELETE CASCADE,
    code_hash      bytea       NOT NULL UNIQUE CHECK (octet_length(code_hash) = 32),
    pin_hash       text        NOT NULL,
    issued_by      bigint      REFERENCES accounts_user(id) ON DELETE SET NULL,
    created_at     timestamptz NOT NULL DEFAULT now(),
    revoked_at     timestamptz,
    failed_pins    integer     NOT NULL DEFAULT 0 CHECK (failed_pins >= 0),
    locked_until   timestamptz
);
-- One badge in use per learner.
CREATE UNIQUE INDEX learner_badges_in_use_idx ON learner_badges (learner_id) WHERE revoked_at IS NULL;

-- +goose Down
DROP TABLE learner_badges;
DROP TABLE qr_sign_ins;
