-- +goose Up
-- Maple's Ed25519 signature over what each certificate says (audit D-13: the approved /verify page shows the
-- signature check). Base64; empty until Maple signs it.
ALTER TABLE certificates ADD COLUMN signature text NOT NULL DEFAULT '';

-- +goose Down
ALTER TABLE certificates DROP COLUMN signature;
