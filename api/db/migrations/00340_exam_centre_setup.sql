-- +goose Up
-- School Connect's Exam centre setup (Edwin's mockup 15, approved 19 Dec 2026): a school sets the rooms it gives
-- external candidates in a sitting, which venue seats how many, the documents Maple checks, and the dates it proposes for
-- its inspection, then sends them to Maple. The school never verifies itself: Maple's own mark is kept beside each part.

-- A venue is offered to candidates once Maple has verified it. Those kept so far were entered by Maple.
ALTER TABLE exam_sitting_centres ADD COLUMN verified_at timestamptz;
ALTER TABLE exam_sitting_centres ADD COLUMN verified_by bigint REFERENCES accounts_user(id) ON DELETE SET NULL;
UPDATE exam_sitting_centres SET verified_at = created_at, verified_by = created_by;

-- What a sitting asks of its centres, versioned with the board's notice: the documents Maple checks, and the fees a
-- centre pays the board.
ALTER TABLE national_exam_requirements ADD COLUMN centre_documents jsonb NOT NULL DEFAULT '[]'
    CHECK (jsonb_typeof(centre_documents) = 'array');
ALTER TABLE national_exam_requirements ADD COLUMN centre_inspection_fee_ugx bigint NOT NULL DEFAULT 0 CHECK (centre_inspection_fee_ugx >= 0);
ALTER TABLE national_exam_requirements ADD COLUMN annex_fee_ugx bigint NOT NULL DEFAULT 0 CHECK (annex_fee_ugx >= 0);

-- The rooms behind a sitting's places. An offer made before rooms were asked for has only its places.
ALTER TABLE exam_centre_offers ADD COLUMN rooms integer CHECK (rooms BETWEEN 1 AND 500);
ALTER TABLE exam_centre_offers ADD COLUMN room_capacity integer CHECK (room_capacity BETWEEN 1 AND 1000);
ALTER TABLE exam_centre_offers ADD CONSTRAINT exam_centre_offers_rooms
    CHECK ((rooms IS NULL) = (room_capacity IS NULL) AND (rooms IS NULL OR rooms * room_capacity = capacity));

-- How a sitting's places are shared among the centre's venues.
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

-- The centre's own files for a sitting. A new file replaces the earlier one, which stays on record.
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

-- The dates the school proposes for its inspection, each annex's, and the verification meeting.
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

-- Each time the school sends its centre to Maple, and what Maple answered. One waits at a time for a sitting.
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

-- +goose Down
DROP TABLE exam_centre_submissions;
DROP TABLE exam_centre_visits;
DROP TABLE exam_centre_documents;
DROP TABLE exam_offer_venues;
ALTER TABLE exam_centre_offers DROP CONSTRAINT exam_centre_offers_rooms;
ALTER TABLE exam_centre_offers DROP COLUMN room_capacity, DROP COLUMN rooms;
ALTER TABLE national_exam_requirements DROP COLUMN annex_fee_ugx, DROP COLUMN centre_inspection_fee_ugx, DROP COLUMN centre_documents;
ALTER TABLE exam_sitting_centres DROP COLUMN verified_by, DROP COLUMN verified_at;
