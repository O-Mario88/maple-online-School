-- +goose Up
-- What a School Network card shows beyond the profile (mobile/src/features/learner/schools): the reviews a school
-- brings from before it listed on Maple, the centre of each district a learner can choose as their area (a school's
-- distance is counted from it to the school's map location), and each learner's own matching choices.

-- Reviews from the school's earlier listing, verified when the profile was: how many, and their stars added up.
ALTER TABLE network_profiles
    ADD COLUMN reviews_before       int NOT NULL DEFAULT 0 CHECK (reviews_before >= 0),
    ADD COLUMN rating_points_before int NOT NULL DEFAULT 0,
    ADD CONSTRAINT network_profiles_rating_points_before_check
        CHECK (rating_points_before BETWEEN reviews_before AND reviews_before * 5),
    -- The chips the school chose for its card; empty shows its curricula, levels and stay or mode.
    ADD COLUMN tags                 text[] NOT NULL DEFAULT '{}' CHECK (cardinality(tags) <= 6);

-- The centre of a district, for "how far" from a learner's chosen area. Districts not here show no distance.
CREATE TABLE network_district_centres (
    district text PRIMARY KEY CHECK (length(district) BETWEEN 1 AND 120),
    lat      numeric(8, 5) NOT NULL CHECK (lat BETWEEN -90 AND 90),
    lng      numeric(8, 5) NOT NULL CHECK (lng BETWEEN -180 AND 180)
);

INSERT INTO network_district_centres (district, lat, lng) VALUES
    ('Kampala', 0.31360, 32.58110), ('Wakiso', 0.40440, 32.45940), ('Mukono', 0.35330, 32.75530),
    ('Jinja', 0.42440, 33.20420), ('Mbarara', -0.60720, 30.65450), ('Kabale', -1.24860, 29.98990),
    ('Gulu', 2.77240, 32.28810), ('Mbale', 1.08210, 34.17500), ('Masaka', -0.33380, 31.73410),
    ('Kabarole', 0.67100, 30.27500), ('Lira', 2.24990, 32.89990), ('Arua', 3.02010, 30.91100),
    ('Hoima', 1.43310, 31.35240), ('Soroti', 1.71460, 33.61110), ('Kasese', 0.18300, 30.08300),
    ('Mityana', 0.41750, 32.02280), ('Luweero', 0.84920, 32.47310), ('Tororo', 0.69280, 34.18090),
    ('Iganga', 0.60920, 33.46860);

-- What a learner chose to share for matching. Only they read it; schools never see it.
CREATE TABLE network_prefs (
    user_id    bigint      PRIMARY KEY REFERENCES accounts_user(id) ON DELETE CASCADE,
    district   text        CHECK (length(district) BETWEEN 1 AND 120),
    curriculum text        CHECK (length(curriculum) BETWEEN 1 AND 120),
    level      text        CHECK (length(level) BETWEEN 1 AND 120),
    stay       text        CHECK (stay IN ('Day', 'Boarding', 'Day & Boarding')),
    subjects   text[]      NOT NULL DEFAULT '{}' CHECK (cardinality(subjects) <= 12),
    updated_at timestamptz NOT NULL DEFAULT now()
);

-- +goose Down
DROP TABLE network_prefs;
DROP TABLE network_district_centres;
ALTER TABLE network_profiles
    DROP CONSTRAINT network_profiles_rating_points_before_check,
    DROP COLUMN tags,
    DROP COLUMN rating_points_before,
    DROP COLUMN reviews_before;
