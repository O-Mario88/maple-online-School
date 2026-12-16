-- +goose Up
-- The certificates Maple awards, so anyone can check one is genuine at /verify by its ID (the code printed and in
-- its QR). A certificate names its holder by their account, so a check always shows the name Maple knows; one Maple
-- withdraws stays on record as withdrawn rather than disappearing, so a check says so.
CREATE TABLE certificates (
    id           bigserial   PRIMARY KEY,
    code         text        NOT NULL UNIQUE CHECK (code ~ '^[A-Z0-9][A-Z0-9-]{3,31}$'),
    holder_id    bigint      NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    title        text        NOT NULL CHECK (title <> ''),
    issuer       text        NOT NULL DEFAULT 'Maple Online School' CHECK (issuer <> ''),
    issued_on    date        NOT NULL,
    competencies text[]      NOT NULL DEFAULT '{}',
    withdrawn_at timestamptz,
    created_at   timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX certificates_holder ON certificates (holder_id);

-- +goose Down
DROP TABLE certificates;
