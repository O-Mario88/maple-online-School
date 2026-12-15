-- +goose Up
-- School admin › School Profile (Dec 2026): a school's leaders edit its public School Network profile, save it as a
-- draft and publish it. The listing (network_profiles) gains what the page shows that it didn't keep: the school's
-- type, ownership, registration number, country, address and map pin, its public contact details, its crest and when
-- the school accepted the School Network policies. Results and gallery photos a school sends wait for Maple to check
-- them; only Maple puts a pass rate or a photo on the listing.
ALTER TABLE network_profiles
    ADD COLUMN school_type        text,
    ADD COLUMN ownership          text,
    ADD COLUMN registration       text,
    ADD COLUMN country            text,
    ADD COLUMN address            text,
    ADD COLUMN map_lat            numeric(8, 5) CHECK (map_lat BETWEEN -90 AND 90),
    ADD COLUMN map_lng            numeric(8, 5) CHECK (map_lng BETWEEN -180 AND 180),
    ADD COLUMN contact_phone      text,
    ADD COLUMN contact_email      text,
    ADD COLUMN website            text,
    -- The crest on the listing, a site_assets key.
    ADD COLUMN crest              text,
    ADD COLUMN policy_accepted_at timestamptz,
    ADD CONSTRAINT network_profiles_map_pin CHECK ((map_lat IS NULL) = (map_lng IS NULL));

-- The changes a school has saved but not published: the page's whole form.
CREATE TABLE network_profile_drafts (
    school_id bigint      PRIMARY KEY REFERENCES institutions_institution(id) ON DELETE CASCADE,
    form      jsonb       NOT NULL CHECK (jsonb_typeof(form) = 'object'),
    saved_by  bigint      REFERENCES accounts_user(id) ON DELETE SET NULL,
    saved_at  timestamptz NOT NULL DEFAULT now()
);

-- Exam results a school sent, with a picture of the official results, until Maple decides.
CREATE TABLE network_result_submissions (
    id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    school_id    bigint      NOT NULL REFERENCES institutions_institution(id) ON DELETE CASCADE,
    exam         text        NOT NULL CHECK (length(exam) BETWEEN 1 AND 40),
    year         smallint    NOT NULL CHECK (year BETWEEN 1900 AND 2200),
    pass_rate    smallint    NOT NULL CHECK (pass_rate BETWEEN 0 AND 100),
    source       text        NOT NULL CHECK (length(source) BETWEEN 1 AND 200),
    evidence     uuid        NOT NULL REFERENCES media_files(id) ON DELETE RESTRICT,
    submitted_by bigint      REFERENCES accounts_user(id) ON DELETE SET NULL,
    submitted_at timestamptz NOT NULL DEFAULT now(),
    decision     text        CHECK (decision IN ('approved', 'rejected')),
    decided_by   bigint      REFERENCES accounts_user(id) ON DELETE SET NULL,
    decided_at   timestamptz,
    CHECK ((decision IS NULL) = (decided_at IS NULL))
);

CREATE INDEX network_result_submissions_waiting ON network_result_submissions (school_id) WHERE decision IS NULL;

-- Gallery photos a school sent, until Maple decides.
CREATE TABLE network_photo_submissions (
    id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    school_id    bigint      NOT NULL REFERENCES institutions_institution(id) ON DELETE CASCADE,
    photo        uuid        NOT NULL REFERENCES media_files(id) ON DELETE RESTRICT,
    submitted_by bigint      REFERENCES accounts_user(id) ON DELETE SET NULL,
    submitted_at timestamptz NOT NULL DEFAULT now(),
    decision     text        CHECK (decision IN ('approved', 'rejected')),
    decided_by   bigint      REFERENCES accounts_user(id) ON DELETE SET NULL,
    decided_at   timestamptz,
    CHECK ((decision IS NULL) = (decided_at IS NULL))
);

CREATE INDEX network_photo_submissions_waiting ON network_photo_submissions (school_id) WHERE decision IS NULL;

-- +goose Down
DROP TABLE network_photo_submissions;
DROP TABLE network_result_submissions;
DROP TABLE network_profile_drafts;
ALTER TABLE network_profiles
    DROP CONSTRAINT network_profiles_map_pin,
    DROP COLUMN policy_accepted_at,
    DROP COLUMN crest,
    DROP COLUMN website,
    DROP COLUMN contact_email,
    DROP COLUMN contact_phone,
    DROP COLUMN map_lng,
    DROP COLUMN map_lat,
    DROP COLUMN address,
    DROP COLUMN country,
    DROP COLUMN registration,
    DROP COLUMN ownership,
    DROP COLUMN school_type;
