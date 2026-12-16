-- +goose Up
-- A curriculum has an identity of its own (docs/global-curriculum.md, step G2): a stable code, the names it was known
-- by, the countries it belongs to and whether learners may choose it. Where a learner lives is theirs, kept on their
-- account, and never decides which curriculum they study.

-- A stable code; only a published curriculum is offered at sign-up. One with no single country (Cambridge, IB) may
-- have no country.
ALTER TABLE curriculum_curriculumtrack
    ADD COLUMN code text CHECK (code ~ '^[A-Z][A-Z0-9_]{1,39}$'),
    ADD COLUMN status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'archived')),
    ALTER COLUMN country_id DROP NOT NULL;
CREATE UNIQUE INDEX curriculum_curriculumtrack_code_uniq ON curriculum_curriculumtrack (code);
UPDATE curriculum_curriculumtrack SET code = 'UG_CBC', status = 'published' WHERE name = 'NCDC';
ALTER TABLE curriculum_curriculumtrack
    ADD CONSTRAINT curriculum_curriculumtrack_published_has_code CHECK (status <> 'published' OR code IS NOT NULL);

-- Earlier names resolve to the same curriculum, so an import or link using one never creates a second.
CREATE TABLE curriculum_track_aliases (
    alias    text PRIMARY KEY CHECK (alias ~ '^[A-Z][A-Z0-9_]{1,39}$'),
    track_id bigint NOT NULL REFERENCES curriculum_curriculumtrack (id) ON DELETE CASCADE
);
INSERT INTO curriculum_track_aliases (alias, track_id)
SELECT a, t.id FROM curriculum_curriculumtrack t, unnest(ARRAY['UG_NCDC', 'NCDC']) a WHERE t.code = 'UG_CBC';

-- The countries a curriculum belongs to: what it is associated with, never a limit on who may study it.
CREATE TABLE curriculum_jurisdictions (
    track_id     bigint NOT NULL REFERENCES curriculum_curriculumtrack (id) ON DELETE CASCADE,
    country_code text   NOT NULL CHECK (country_code ~ '^[A-Z]{2}$'),
    PRIMARY KEY (track_id, country_code)
);
INSERT INTO curriculum_jurisdictions (track_id, country_code)
SELECT t.id, c.code FROM curriculum_curriculumtrack t JOIN curriculum_country c ON c.id = t.country_id;

-- Where the learner lives, kept on the account (sign-up's country), and the time zone their times are shown in.
UPDATE accounts_user u SET country_code = s.home_country FROM account_setups s
WHERE s.account_id = u.id AND s.home_country IS NOT NULL;
ALTER TABLE account_setups DROP COLUMN home_country;
ALTER TABLE accounts_user ADD COLUMN time_zone text;

-- +goose Down
ALTER TABLE accounts_user DROP COLUMN time_zone;
ALTER TABLE account_setups ADD COLUMN home_country text CHECK (home_country ~ '^[A-Z]{2}$');
UPDATE account_setups s SET home_country = u.country_code FROM accounts_user u
WHERE u.id = s.account_id AND u.country_code ~ '^[A-Z]{2}$';
DROP TABLE curriculum_jurisdictions;
DROP TABLE curriculum_track_aliases;
ALTER TABLE curriculum_curriculumtrack DROP CONSTRAINT curriculum_curriculumtrack_published_has_code;
DROP INDEX curriculum_curriculumtrack_code_uniq;
ALTER TABLE curriculum_curriculumtrack DROP COLUMN status, DROP COLUMN code;
