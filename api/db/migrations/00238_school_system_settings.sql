-- +goose Up
-- School admin › Settings (docs/school-settings-permissions.md, S3): the System Settings rows and the plan card.
--
-- A school's own record of how it runs: the languages it teaches and writes to families in, the time zone its dates
-- are read in, and how many years it keeps records (its stated policy; Maple doesn't delete records on it).
CREATE TABLE school_system_settings (
    school_id       bigint      PRIMARY KEY REFERENCES institutions_institution(id) ON DELETE CASCADE,
    languages       text[]      NOT NULL DEFAULT '{}' CHECK (cardinality(languages) <= 10),
    time_zone       text        NOT NULL DEFAULT 'Africa/Kampala' CHECK (time_zone IN ('Africa/Kampala', 'Africa/Nairobi', 'Africa/Dar_es_Salaam', 'Africa/Kigali')),
    retention_years int         NOT NULL DEFAULT 7 CHECK (retention_years BETWEEN 1 AND 50),
    updated_by      bigint      REFERENCES accounts_user(id) ON DELETE SET NULL,
    updated_at      timestamptz NOT NULL DEFAULT now()
);

-- What a plan version offers, in a few lines, as the Settings page's plan card lists them.
ALTER TABLE school_plan_versions
    ADD COLUMN highlights text[] NOT NULL DEFAULT '{}' CHECK (cardinality(highlights) <= 12);

-- +goose Down
ALTER TABLE school_plan_versions DROP COLUMN highlights;
DROP TABLE school_system_settings;
