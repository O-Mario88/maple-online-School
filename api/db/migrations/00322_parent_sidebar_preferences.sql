-- +goose Up
-- A parent's menu state (the parent navigation standard, 18 Dec 2026): the child chosen in the parent top bar, kept
-- across devices, and the sidebar's own collapsed state. It holds only menu state: no records, fees or permissions.
-- child_key names a child as the parent frame does (parent_portal_children.child_key, or student-<id> for an approved
-- family link). There is no foreign key: the API checks on every read and write that the child is still the parent's,
-- and a child no longer linked is never answered for. Revision guards against lost writes from two devices.
CREATE TABLE IF NOT EXISTS parent_sidebar_preferences (
    user_id         BIGINT      PRIMARY KEY REFERENCES accounts_user(id) ON DELETE CASCADE,
    child_key       TEXT        NULL CHECK (child_key IS NULL OR length(child_key) BETWEEN 1 AND 64),
    collapsed       BOOLEAN     NOT NULL DEFAULT false,
    expanded_groups TEXT[]      NOT NULL DEFAULT '{}',
    revision        BIGINT      NOT NULL DEFAULT 1 CHECK (revision > 0),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- +goose Down
DROP TABLE IF EXISTS parent_sidebar_preferences;
