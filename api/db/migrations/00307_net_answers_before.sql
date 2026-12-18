-- +goose Up
-- The answers a School Network question brought from before Maple's records, beside the reactions, comments
-- and shares it brought (00279); its answer count is these plus the answers since.
ALTER TABLE net_posts
    ADD COLUMN answers_before int NOT NULL DEFAULT 0 CHECK (answers_before >= 0);

-- +goose Down
ALTER TABLE net_posts DROP COLUMN answers_before;
