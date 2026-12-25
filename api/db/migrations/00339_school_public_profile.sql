-- +goose Up
-- The learner's school profile (Edwin's School Connect mockup 04), which the school writes on its prospectus
-- (mockup 18): its words and pictures, last year's people so growth can be worked out, its campus, its yearly fees,
-- and the grades behind each verified pass rate.
ALTER TABLE network_profiles
    ADD COLUMN tagline text NOT NULL DEFAULT '' CHECK (length(tagline) <= 120),
    -- The stored pictures' keys, as gallery keeps them.
    ADD COLUMN cover text,
    ADD COLUMN sports_photo text,
    -- A year ago, so the growth shown is worked out; empty when the school hasn't said.
    ADD COLUMN learners_before integer CHECK (learners_before > 0),
    ADD COLUMN teachers_before integer CHECK (teachers_before > 0),
    -- Books, devices, laboratory sets and library items, as the school counts them.
    ADD COLUMN learning_resources integer CHECK (learning_resources >= 0),
    ADD COLUMN fees_year smallint CHECK (fees_year BETWEEN 2000 AND 2200),
    ADD COLUMN fees_include text NOT NULL DEFAULT '' CHECK (length(fees_include) <= 300),
    -- When Maple checked the fees against the school's own published ones; empty until then.
    ADD COLUMN fees_verified_at timestamptz;

CREATE TABLE network_campus_spaces (
    id bigserial PRIMARY KEY,
    school_id bigint NOT NULL REFERENCES network_profiles (school_id) ON DELETE CASCADE,
    title text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 80),
    photo text,
    available boolean NOT NULL DEFAULT true,
    position smallint NOT NULL DEFAULT 0,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (school_id, title)
);

CREATE TABLE network_fee_lines (
    id bigserial PRIMARY KEY,
    school_id bigint NOT NULL REFERENCES network_profiles (school_id) ON DELETE CASCADE,
    label text NOT NULL CHECK (length(btrim(label)) BETWEEN 1 AND 80),
    -- For the whole academic year.
    amount_ugx bigint NOT NULL CHECK (amount_ugx > 0),
    position smallint NOT NULL DEFAULT 0,
    UNIQUE (school_id, label)
);

ALTER TABLE network_result_submissions
    ADD COLUMN candidates integer CHECK (candidates > 0),
    ADD COLUMN distinctions integer CHECK (distinctions >= 0),
    ADD COLUMN credits integer CHECK (credits >= 0),
    ADD COLUMN passes integer CHECK (passes >= 0),
    -- All four or none, and never at odds with the pass rate they explain.
    ADD CONSTRAINT network_result_submissions_grades CHECK (
        num_nulls(candidates, distinctions, credits, passes) = 4
        OR (num_nulls(candidates, distinctions, credits, passes) = 0
            AND distinctions + credits + passes <= candidates
            AND pass_rate = round(100.0 * (distinctions + credits + passes) / candidates)));

-- +goose Down
ALTER TABLE network_result_submissions
    DROP CONSTRAINT network_result_submissions_grades,
    DROP COLUMN passes, DROP COLUMN credits, DROP COLUMN distinctions, DROP COLUMN candidates;
DROP TABLE network_fee_lines;
DROP TABLE network_campus_spaces;
ALTER TABLE network_profiles
    DROP COLUMN fees_verified_at, DROP COLUMN fees_include, DROP COLUMN fees_year, DROP COLUMN learning_resources,
    DROP COLUMN teachers_before, DROP COLUMN learners_before, DROP COLUMN sports_photo, DROP COLUMN cover, DROP COLUMN tagline;
