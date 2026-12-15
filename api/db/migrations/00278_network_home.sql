-- +goose Up
-- What the School Network home's right column shows beyond the feed (mobile/src/lib/network/live-feed.ts): the
-- school Maple is featuring, and for Trending in Education, each hashtag's posts from before Maple's own records.

-- A school Maple features until this time, and the Maple staff member who chose it. Null is not featured.
ALTER TABLE network_profiles
    ADD COLUMN featured_until timestamptz,
    ADD COLUMN featured_by    bigint REFERENCES accounts_user (id);

-- Posts using a hashtag before the network's records began ('#' included, spelt as it is shown; one row per tag
-- whatever its case), counted with the network's own posts that use it.
CREATE TABLE net_tags_before (
    tag   text PRIMARY KEY CHECK (tag ~ '^#[A-Za-z][A-Za-z0-9_]*$' AND char_length(tag) <= 60),
    posts int  NOT NULL CHECK (posts >= 0)
);
CREATE UNIQUE INDEX net_tags_before_lower ON net_tags_before (lower(tag));

-- +goose Down
DROP TABLE net_tags_before;
ALTER TABLE network_profiles
    DROP COLUMN featured_by,
    DROP COLUMN featured_until;
