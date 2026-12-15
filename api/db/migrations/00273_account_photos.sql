-- +goose Up
-- A person's photo, the site image shown beside their name in the app's header.
ALTER TABLE accounts_user ADD COLUMN photo_key text;

-- +goose Down
ALTER TABLE accounts_user DROP COLUMN photo_key;
