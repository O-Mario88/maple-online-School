-- +goose Up
-- Uploaded images (profile photos, class and course pictures). The bytes live in the media store
-- (a folder in development, object storage when one is plugged in); this is what each one is and
-- whose it is. They are served only by signed links that expire.
CREATE TABLE media_files (
    id           uuid   PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id     bigint REFERENCES accounts_user(id),
    content_type text   NOT NULL CHECK (content_type IN ('image/jpeg', 'image/png', 'image/webp')),
    size_bytes   int    NOT NULL CHECK (size_bytes BETWEEN 1 AND 5242880),
    sha256       text   NOT NULL,
    storage_key  text   NOT NULL UNIQUE,
    created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX media_files_owner ON media_files (owner_id);

-- A person's photo, shown beside their name (the top bar, a tutor's card, a class's teacher).
CREATE TABLE profile_photos (
    user_id    bigint PRIMARY KEY REFERENCES accounts_user(id),
    media_id   uuid   NOT NULL REFERENCES media_files(id),
    updated_at timestamptz NOT NULL DEFAULT now()
);

-- +goose Down
DROP TABLE profile_photos;
DROP TABLE media_files;
