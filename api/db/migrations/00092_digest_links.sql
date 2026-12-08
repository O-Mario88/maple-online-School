-- +goose Up
-- A family's weekly digest link: opened from WhatsApp or SMS without signing in. Only a hash of the token is
-- kept, so the table can't be read back into working links. A link names the parent it was sent to, the child
-- and the week; it lasts two weeks, and it stops working once the parent's link to the child is not approved.
CREATE TABLE digest_links (
    id         bigserial PRIMARY KEY,
    token_hash bytea       NOT NULL UNIQUE CHECK (octet_length(token_hash) = 32),
    parent_id  bigint      NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    student_id bigint      NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    week_start date        NOT NULL CHECK (extract(isodow FROM week_start) = 1),
    expires_at timestamptz NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    CHECK (expires_at > created_at)
);
CREATE INDEX digest_links_student_idx ON digest_links (student_id);

-- +goose Down
DROP TABLE digest_links;
