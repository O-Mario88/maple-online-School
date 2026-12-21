-- +goose Up
-- What a school shows of its life beyond results (Edwin's School Connect mockups 04, 05 and 18): the sports and clubs
-- it lists, and its Competency-Based Curriculum projects. Learners read them on the comparison and the profile.
ALTER TABLE network_profiles
    ADD COLUMN sports text[] NOT NULL DEFAULT '{}' CHECK (cardinality(sports) <= 24),
    ADD COLUMN clubs text[] NOT NULL DEFAULT '{}' CHECK (cardinality(clubs) <= 24);

CREATE TABLE network_projects (
    id bigserial PRIMARY KEY,
    school_id bigint NOT NULL REFERENCES network_profiles (school_id) ON DELETE CASCADE,
    title text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 120),
    -- The learning area and the class that did it, such as Agriculture and Senior 3.
    area text NOT NULL DEFAULT '' CHECK (length(area) <= 60),
    class_label text NOT NULL DEFAULT '' CHECK (length(class_label) <= 40),
    -- The stored picture's key, as network_profiles.gallery keeps them.
    photo text,
    position smallint NOT NULL DEFAULT 0,
    -- Shown to learners from this moment; empty while the school is still preparing it.
    published_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (school_id, title)
);
CREATE INDEX network_projects_shown_idx ON network_projects (school_id, position, id) WHERE published_at IS NOT NULL;

-- +goose Down
DROP TABLE network_projects;
ALTER TABLE network_profiles DROP COLUMN clubs, DROP COLUMN sports;
