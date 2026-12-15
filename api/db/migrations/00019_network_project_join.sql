-- +goose Up
-- A learner joining a School Network project is a "join" reaction on the project post.
ALTER TABLE net_reactions DROP CONSTRAINT net_reactions_kind_check;
ALTER TABLE net_reactions ADD CONSTRAINT net_reactions_kind_check CHECK (kind IN ('like', 'helpful', 'save', 'join'));

-- +goose Down
DELETE FROM net_reactions WHERE kind = 'join';
ALTER TABLE net_reactions DROP CONSTRAINT net_reactions_kind_check;
ALTER TABLE net_reactions ADD CONSTRAINT net_reactions_kind_check CHECK (kind IN ('like', 'helpful', 'save'));
