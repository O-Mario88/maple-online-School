-- +goose Up
-- Where an account's learner lives is its own choice, apart from the curriculum they study: a learner in Kenya may
-- study Uganda's. Null on set-ups saved before it, which read as the curriculum's country.
ALTER TABLE account_setups ADD COLUMN home_country text CHECK (home_country ~ '^[A-Z]{2}$');

-- A curriculum is shown by its own name. Uganda's track keeps its stored name, which earlier migrations look it up by.
ALTER TABLE curriculum_curriculumtrack ADD COLUMN display_name text NOT NULL DEFAULT '';
UPDATE curriculum_curriculumtrack SET display_name = 'Uganda CBC' WHERE name = 'NCDC';

-- A school's settings name its curriculum the same way, UNEB being the body that examines it.
ALTER TABLE school_settings_profile ALTER COLUMN curriculum_label SET DEFAULT 'Uganda CBC (competency-based curriculum)';
UPDATE school_settings_profile SET curriculum_label = 'Uganda CBC (competency-based curriculum)'
WHERE curriculum_label = 'UNEB (Uganda National Curriculum)';

-- +goose Down
UPDATE school_settings_profile SET curriculum_label = 'UNEB (Uganda National Curriculum)'
WHERE curriculum_label = 'Uganda CBC (competency-based curriculum)';
ALTER TABLE school_settings_profile ALTER COLUMN curriculum_label SET DEFAULT 'UNEB (Uganda National Curriculum)';
ALTER TABLE curriculum_curriculumtrack DROP COLUMN display_name;
ALTER TABLE account_setups DROP COLUMN home_country;
