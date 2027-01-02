-- +goose Up
-- A learner's likes of the Shorts on their own page, one each, added to the figure a Short started with. The public
-- page's Shorts keep theirs in short_reactions, under ids of their own that may be the same as a learner Short's.
CREATE TABLE learner_short_likes (
    short_id bigint NOT NULL REFERENCES maple_shorts (id) ON DELETE CASCADE,
    learner_user_id bigint NOT NULL REFERENCES accounts_user (id) ON DELETE CASCADE,
    liked_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (short_id, learner_user_id)
);
CREATE INDEX idx_learner_short_likes_learner ON learner_short_likes (learner_user_id);

-- +goose Down
DROP TABLE learner_short_likes;
