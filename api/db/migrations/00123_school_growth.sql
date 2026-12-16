-- +goose Up
-- School Growth brings forward measures named by what they count, such as "reason:pin:Programme interest (STEM)",
-- "section:Facilities & Gallery" and "trend:views:2026-11": a measure may now hold digits, brackets, "&", commas and
-- full stops, up to 120 characters.
ALTER TABLE school_brought_forward DROP CONSTRAINT school_brought_forward_measure_check;
ALTER TABLE school_brought_forward
    ADD CONSTRAINT school_brought_forward_measure_check CHECK (measure ~ '^[a-z][A-Za-z0-9_:() &,.-]{0,120}$');

-- The photos of the school's facilities on its School Network profile, as site asset keys in the order they show.
ALTER TABLE network_profiles ADD COLUMN gallery text[] NOT NULL DEFAULT '{}' CHECK (cardinality(gallery) <= 24);

-- +goose Down
ALTER TABLE network_profiles DROP COLUMN gallery;
DELETE FROM school_brought_forward WHERE measure !~ '^[a-z][A-Za-z_: -]{0,60}$';
ALTER TABLE school_brought_forward DROP CONSTRAINT school_brought_forward_measure_check;
ALTER TABLE school_brought_forward
    ADD CONSTRAINT school_brought_forward_measure_check CHECK (measure ~ '^[a-z][A-Za-z_: -]{0,60}$');
