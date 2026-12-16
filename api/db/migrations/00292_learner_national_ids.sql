-- +goose Up
-- A learner's national identifiers (docs/kenya-assessment-chain.md, A2): in Kenya the KNEC Assessment Number, issued
-- at Grade 3 and used to track the learner to Grade 12 (KNEC Senior School roll-out letter 4.2, 4.3), and the NEMIS
-- UPI. They belong to the learner, not to a class, so moving from Grade 9 to Grade 10 keeps them. Only the learner's
-- school confirms that it has seen their KJSEA Performance Report, which Senior School registration needs (4.4).
CREATE TABLE learner_national_ids (
    account_id             bigint NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    country_code           text NOT NULL CHECK (country_code ~ '^[A-Z]{2}$'),
    knec_assessment_number text CHECK (knec_assessment_number ~ '^[A-Z0-9][A-Z0-9/-]{0,31}$'),
    nemis_upi              text CHECK (nemis_upi ~ '^[A-Z0-9][A-Z0-9/-]{0,31}$'),
    kjsea_report_verified  boolean NOT NULL DEFAULT false,
    verified_by            bigint REFERENCES accounts_user(id) ON DELETE SET NULL,
    verified_at            timestamptz,
    updated_at             timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (account_id, country_code),
    CHECK (NOT kjsea_report_verified OR verified_at IS NOT NULL)
);
CREATE UNIQUE INDEX learner_national_ids_knec_number ON learner_national_ids (country_code, knec_assessment_number)
    WHERE knec_assessment_number IS NOT NULL;

-- +goose Down
DROP TABLE learner_national_ids;
