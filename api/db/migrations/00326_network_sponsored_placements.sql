-- +goose Up
-- School Connect (Edwin's brief, 18 Dec 2026): a school may pay for a sponsored place in discovery. It is shown apart
-- from the ranked results, labelled, and never changes a school's score or its place in the ranking.
CREATE TABLE network_sponsored_placements (
    id         bigint      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    school_id  bigint      NOT NULL REFERENCES network_profiles(school_id) ON DELETE CASCADE,
    starts_on  date        NOT NULL,
    ends_on    date        NOT NULL,
    created_by bigint      REFERENCES accounts_user(id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    CHECK (ends_on >= starts_on)
);

CREATE INDEX network_sponsored_placements_live ON network_sponsored_placements (ends_on, starts_on);

-- +goose Down
DROP TABLE network_sponsored_placements;
