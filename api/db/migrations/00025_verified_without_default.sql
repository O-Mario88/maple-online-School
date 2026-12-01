-- +goose Up
-- 00024 gave verified_at a default of now() so existing people and schools stayed verified. Keeping
-- that default made every new school and account verified too (D4). Rows that exist keep their value;
-- from here on a row is verified only where the code says so.
ALTER TABLE accounts_user ALTER COLUMN verified_at DROP DEFAULT;
ALTER TABLE institutions_institution ALTER COLUMN verified_at DROP DEFAULT;

-- +goose Down
ALTER TABLE institutions_institution ALTER COLUMN verified_at SET DEFAULT now();
ALTER TABLE accounts_user ALTER COLUMN verified_at SET DEFAULT now();
