-- +goose Up
-- What a School Network post shows beyond its words and pictures (mobile/src/features/network/feed/PostCard.tsx):
-- a teacher's concept map, the reactions, comments and shares a post brought from before Maple's records, and
-- each time someone shares it.

ALTER TABLE net_posts
    -- {"centre": "Ecosystems", "nodes": [{"label": "Food Chains", "tone": "rose"}, ...]}, checked by the API.
    ADD COLUMN concept         jsonb CHECK (concept IS NULL OR jsonb_typeof(concept) = 'object'),
    ADD COLUMN likes_before    int NOT NULL DEFAULT 0 CHECK (likes_before >= 0),
    ADD COLUMN comments_before int NOT NULL DEFAULT 0 CHECK (comments_before >= 0),
    ADD COLUMN shares_before   int NOT NULL DEFAULT 0 CHECK (shares_before >= 0);

-- Each time someone shared a post they can see.
CREATE TABLE net_shares (
    id         bigserial PRIMARY KEY,
    post_id    bigint      NOT NULL REFERENCES net_posts (id),
    user_id    bigint      NOT NULL REFERENCES accounts_user (id),
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX net_shares_post ON net_shares (post_id);

-- +goose Down
DROP TABLE net_shares;
ALTER TABLE net_posts
    DROP COLUMN shares_before,
    DROP COLUMN comments_before,
    DROP COLUMN likes_before,
    DROP COLUMN concept;
