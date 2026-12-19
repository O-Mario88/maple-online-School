-- +goose Up
-- School Connect screens (Edwin's mockups 01, 06, 10–17, approved 19 Dec 2026): a verified exam centre carries the
-- board's centre number, and the candidates of a sitting may sit at a separate venue with its own board code (the
-- centre's annex), its hall, address and capacity. An application names the venue its candidate sits at.
ALTER TABLE national_exam_types ADD COLUMN country text NOT NULL DEFAULT 'Uganda';

ALTER TABLE network_exam_centres ADD COLUMN centre_number text CHECK (centre_number ~ '^[A-Z0-9/-]{2,16}$');
CREATE UNIQUE INDEX network_exam_centres_number_key ON network_exam_centres (centre_number) WHERE centre_number IS NOT NULL;

CREATE TABLE exam_sitting_centres (
    id bigserial PRIMARY KEY,
    school_id bigint NOT NULL REFERENCES network_exam_centres (school_id) ON DELETE CASCADE,
    code text NOT NULL CHECK (code ~ '^[A-Z0-9/-]{2,16}$'),
    name text NOT NULL CHECK (length(trim(name)) > 0),
    kind text NOT NULL DEFAULT 'main' CHECK (kind IN ('main', 'annex')),
    hall text NOT NULL DEFAULT '',
    address text NOT NULL DEFAULT '',
    capacity integer NOT NULL DEFAULT 0 CHECK (capacity >= 0),
    map_lat numeric(8, 5),
    map_lng numeric(8, 5),
    created_by bigint REFERENCES accounts_user (id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (code)
);
CREATE INDEX exam_sitting_centres_school_idx ON exam_sitting_centres (school_id, kind, code);

ALTER TABLE exam_registration_applications
    ADD COLUMN sitting_centre_id bigint REFERENCES exam_sitting_centres (id) ON DELETE SET NULL;

-- +goose Down
ALTER TABLE exam_registration_applications DROP COLUMN sitting_centre_id;
DROP TABLE exam_sitting_centres;
DROP INDEX network_exam_centres_number_key;
ALTER TABLE network_exam_centres DROP COLUMN centre_number;
ALTER TABLE national_exam_types DROP COLUMN country;
