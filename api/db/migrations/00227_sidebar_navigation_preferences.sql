-- +goose Up
-- Persist per-user desktop sidebar preferences (collapsed rail state and expanded navigation groups)
-- across devices and sessions for both Platform Admin (Maple Command) and Institution Admin sidebars.
CREATE TABLE IF NOT EXISTS user_sidebar_preferences (
    user_id         BIGINT      NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    scope           TEXT        NOT NULL CHECK (scope IN ('command', 'school')),
    collapsed       BOOLEAN     NOT NULL DEFAULT false,
    expanded_groups TEXT[]      NOT NULL DEFAULT '{}',
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, scope)
);

CREATE INDEX IF NOT EXISTS idx_user_sidebar_preferences_updated
    ON user_sidebar_preferences (updated_at DESC);

-- +goose Down
DROP TABLE IF EXISTS user_sidebar_preferences;
