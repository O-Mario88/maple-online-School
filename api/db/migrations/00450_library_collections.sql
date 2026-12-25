-- +goose Up
-- Study collections (Edwin's library audit of 23 December 2026, section 7): a reader groups the library books they can
-- see under names of their own, such as "UCE revision". Each belongs to one reader, who alone sees and changes it.
-- Numbered 00450, kept free by the navigation thread; goose runs with allow-missing, so lower numbers landing later
-- still apply.
CREATE TABLE library_collections (
    id bigserial PRIMARY KEY,
    owner_id bigint NOT NULL REFERENCES accounts_user (id) ON DELETE CASCADE,
    name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 60 AND name = btrim(name)),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX library_collections_owner_name ON library_collections (owner_id, lower(name));

CREATE TABLE library_collection_items (
    collection_id bigint NOT NULL REFERENCES library_collections (id) ON DELETE CASCADE,
    item_id uuid NOT NULL REFERENCES resources_contentitem (id) ON DELETE CASCADE,
    added_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (collection_id, item_id)
);
CREATE INDEX library_collection_items_item ON library_collection_items (item_id);

-- +goose Down
DROP TABLE library_collection_items;
DROP TABLE library_collections;
