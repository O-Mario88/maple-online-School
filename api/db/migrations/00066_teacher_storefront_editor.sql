-- +goose Up
-- Persist teacher storefront editor configuration (display name, featured subjects,
-- weekly tutoring hours, timezone, and growth promotions).
ALTER TABLE teacher_storefronts
    ADD COLUMN IF NOT EXISTS editor_config jsonb NOT NULL DEFAULT '{}'::jsonb;

-- +goose Down
ALTER TABLE teacher_storefronts DROP COLUMN IF EXISTS editor_config;
