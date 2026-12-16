-- +goose Up
-- School admin › Onboarding (docs/school-onboarding.md, O1): what the wizard saves beyond the school and its profile.
--
-- The school's motto and banner, shown on its preview and listing. The logo stays in institutions_institution.logo,
-- which onboarding fills with the uploaded picture's media id.
ALTER TABLE institutions_institution
    ADD COLUMN motto  text NOT NULL DEFAULT '' CHECK (char_length(motto) <= 120),
    ADD COLUMN banner uuid REFERENCES media_files(id) ON DELETE SET NULL;

-- Where a school stands in the wizard: the curriculum template and plan it chose, and when it finished each step.
-- The plan is a choice, not a subscription: nothing is charged until Maple verifies the school and it accepts the
-- contract. A template other than UNEB is a request for Maple to set it up with the school.
CREATE TABLE school_onboarding (
    school_id          bigint      PRIMARY KEY REFERENCES institutions_institution(id) ON DELETE CASCADE,
    curriculum         text        CHECK (curriculum IN ('uneb', 'kcse', 'waec', 'igcse', 'ib', 'custom')),
    plan_id            text,
    plan_version       text,
    profile_done_at    timestamptz,
    curriculum_done_at timestamptz,
    import_done_at     timestamptz,
    plan_done_at       timestamptz,
    updated_by         bigint      REFERENCES accounts_user(id) ON DELETE SET NULL,
    updated_at         timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY (plan_id, plan_version) REFERENCES school_plan_versions(plan_id, version),
    CHECK ((plan_id IS NULL) = (plan_version IS NULL)),
    CHECK (curriculum_done_at IS NULL OR curriculum IS NOT NULL),
    CHECK (plan_done_at IS NULL OR plan_id IS NOT NULL)
);

-- +goose Down
DROP TABLE school_onboarding;
ALTER TABLE institutions_institution DROP COLUMN banner, DROP COLUMN motto;
