-- +goose Up
-- A school gives its examination centre number at onboarding (Edwin, 21 Dec 2026), so there is no separate setup or
-- verification of a centre. A school is an examination centre once it has given its number and Maple has verified the
-- school itself; network_exam_centres.verified_at is no longer asked for and only keeps what was recorded before.

-- A school has its number before it is listed on the School Network.
ALTER TABLE network_exam_centres DROP CONSTRAINT network_exam_centres_school_id_fkey;
ALTER TABLE network_exam_centres ADD CONSTRAINT network_exam_centres_school_id_fkey
    FOREIGN KEY (school_id) REFERENCES institutions_institution (id) ON DELETE CASCADE;
COMMENT ON COLUMN network_exam_centres.verified_at IS 'Kept from before 00345; is_exam_centre() decides.';

-- +goose StatementBegin
CREATE FUNCTION is_exam_centre(school bigint) RETURNS boolean LANGUAGE sql STABLE AS $$
    SELECT EXISTS (SELECT 1 FROM network_exam_centres c JOIN institutions_institution i ON i.id = c.school_id
        WHERE c.school_id = school AND c.centre_number IS NOT NULL AND i.verified_at IS NOT NULL AND i.is_active)
$$;
-- +goose StatementEnd

DROP TABLE exam_centre_submissions;
DROP TABLE exam_centre_visits;
DROP TABLE exam_centre_documents;
DROP TABLE exam_offer_venues;
ALTER TABLE network_exam_centres DROP CONSTRAINT network_exam_centres_certificate, DROP COLUMN valid_until, DROP COLUMN valid_from, DROP COLUMN board_ref;
ALTER TABLE exam_centre_offers DROP CONSTRAINT exam_centre_offers_rooms, DROP COLUMN room_capacity, DROP COLUMN rooms;
ALTER TABLE national_exam_requirements DROP COLUMN annex_fee_ugx, DROP COLUMN centre_inspection_fee_ugx, DROP COLUMN centre_documents;
ALTER TABLE exam_sitting_centres DROP COLUMN verified_by, DROP COLUMN verified_at;

-- +goose Down
ALTER TABLE exam_sitting_centres ADD COLUMN verified_at timestamptz;
ALTER TABLE exam_sitting_centres ADD COLUMN verified_by bigint REFERENCES accounts_user(id) ON DELETE SET NULL;
UPDATE exam_sitting_centres SET verified_at = created_at, verified_by = created_by;
ALTER TABLE national_exam_requirements ADD COLUMN centre_documents jsonb NOT NULL DEFAULT '[]'
    CHECK (jsonb_typeof(centre_documents) = 'array');
ALTER TABLE national_exam_requirements ADD COLUMN centre_inspection_fee_ugx bigint NOT NULL DEFAULT 0 CHECK (centre_inspection_fee_ugx >= 0);
ALTER TABLE national_exam_requirements ADD COLUMN annex_fee_ugx bigint NOT NULL DEFAULT 0 CHECK (annex_fee_ugx >= 0);
ALTER TABLE exam_centre_offers ADD COLUMN rooms integer CHECK (rooms BETWEEN 1 AND 500);
ALTER TABLE exam_centre_offers ADD COLUMN room_capacity integer CHECK (room_capacity BETWEEN 1 AND 1000);
ALTER TABLE exam_centre_offers ADD CONSTRAINT exam_centre_offers_rooms
    CHECK ((rooms IS NULL) = (room_capacity IS NULL) AND (rooms IS NULL OR rooms * room_capacity = capacity));
CREATE TABLE exam_offer_venues (
    school_id bigint NOT NULL,
    exam_code text NOT NULL,
    exam_year smallint NOT NULL,
    sitting_centre_id bigint NOT NULL REFERENCES exam_sitting_centres(id) ON DELETE CASCADE,
    places integer NOT NULL CHECK (places >= 0),
    PRIMARY KEY (school_id, exam_code, exam_year, sitting_centre_id),
    FOREIGN KEY (school_id, exam_code, exam_year) REFERENCES exam_centre_offers(school_id, exam_code, exam_year) ON DELETE CASCADE
);
CREATE INDEX exam_offer_venues_venue_idx ON exam_offer_venues (sitting_centre_id);
CREATE TABLE exam_centre_documents (
    id bigserial PRIMARY KEY,
    school_id bigint NOT NULL REFERENCES network_exam_centres(school_id) ON DELETE CASCADE,
    exam_code text NOT NULL REFERENCES national_exam_types(code),
    exam_year smallint NOT NULL,
    doc_key text NOT NULL,
    file_name text NOT NULL,
    mime_type text NOT NULL,
    size_bytes integer NOT NULL CHECK (size_bytes > 0),
    blob_key text NOT NULL UNIQUE,
    status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'rejected', 'replaced')),
    review_note text NOT NULL DEFAULT '',
    reviewed_by bigint REFERENCES accounts_user(id),
    uploaded_by bigint NOT NULL REFERENCES accounts_user(id),
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX exam_centre_documents_live ON exam_centre_documents (school_id, exam_code, exam_year, doc_key) WHERE status <> 'replaced';
CREATE TABLE exam_centre_visits (
    id bigserial PRIMARY KEY,
    school_id bigint NOT NULL REFERENCES network_exam_centres(school_id) ON DELETE CASCADE,
    exam_code text NOT NULL REFERENCES national_exam_types(code),
    exam_year smallint NOT NULL,
    kind text NOT NULL CHECK (kind IN ('inspection', 'annex', 'meeting')),
    sitting_centre_id bigint REFERENCES exam_sitting_centres(id) ON DELETE CASCADE,
    starts_at timestamptz NOT NULL,
    proposed_by bigint NOT NULL REFERENCES accounts_user(id),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CHECK ((kind = 'annex') = (sitting_centre_id IS NOT NULL)),
    UNIQUE NULLS NOT DISTINCT (school_id, exam_code, exam_year, kind, sitting_centre_id)
);
CREATE TABLE exam_centre_submissions (
    id bigserial PRIMARY KEY,
    school_id bigint NOT NULL REFERENCES network_exam_centres(school_id) ON DELETE CASCADE,
    exam_code text NOT NULL REFERENCES national_exam_types(code),
    exam_year smallint NOT NULL,
    status text NOT NULL DEFAULT 'submitted' CHECK (status IN ('submitted', 'approved', 'returned')),
    note text NOT NULL DEFAULT '',
    submitted_by bigint NOT NULL REFERENCES accounts_user(id),
    submitted_at timestamptz NOT NULL DEFAULT now(),
    decided_by bigint REFERENCES accounts_user(id),
    decided_at timestamptz,
    CHECK ((status = 'submitted') = (decided_at IS NULL)),
    CHECK ((decided_at IS NULL) = (decided_by IS NULL))
);
CREATE UNIQUE INDEX exam_centre_submissions_waiting ON exam_centre_submissions (school_id, exam_code, exam_year) WHERE status = 'submitted';
CREATE INDEX exam_centre_submissions_school_idx ON exam_centre_submissions (school_id, exam_code, exam_year, id DESC);
ALTER TABLE exam_centre_submissions
    ADD COLUMN board_ref text NOT NULL DEFAULT '' CHECK (length(board_ref) <= 60),
    ADD COLUMN valid_from date,
    ADD COLUMN valid_until date,
    ADD COLUMN checked_by bigint REFERENCES accounts_user (id) ON DELETE SET NULL,
    ADD COLUMN checked_at timestamptz,
    ADD CONSTRAINT exam_centre_submissions_checked CHECK (
        num_nulls(checked_at, valid_from, valid_until) IN (0, 3) AND (checked_at IS NULL) = (board_ref = '') AND valid_until > valid_from);
ALTER TABLE network_exam_centres
    ADD COLUMN board_ref text NOT NULL DEFAULT '' CHECK (length(board_ref) <= 60),
    ADD COLUMN valid_from date,
    ADD COLUMN valid_until date,
    ADD CONSTRAINT network_exam_centres_certificate CHECK (
        num_nulls(valid_from, valid_until) IN (0, 2) AND (valid_from IS NULL) = (board_ref = '') AND valid_until > valid_from);
CREATE INDEX exam_centre_submissions_queue_idx ON exam_centre_submissions (submitted_at, id) WHERE status = 'submitted';
DROP FUNCTION is_exam_centre(bigint);
-- Centres of schools that were never listed can't be kept under the old rule.
DELETE FROM network_exam_centres c WHERE NOT EXISTS (SELECT 1 FROM network_profiles p WHERE p.school_id = c.school_id);
ALTER TABLE network_exam_centres DROP CONSTRAINT network_exam_centres_school_id_fkey;
ALTER TABLE network_exam_centres ADD CONSTRAINT network_exam_centres_school_id_fkey
    FOREIGN KEY (school_id) REFERENCES network_profiles (school_id) ON DELETE CASCADE;
COMMENT ON COLUMN network_exam_centres.verified_at IS NULL;
