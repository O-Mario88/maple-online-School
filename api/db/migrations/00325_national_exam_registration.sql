-- +goose Up
-- Maple School Connect, national examination registration (Edwin's brief, 18 Dec 2026). An independent learner
-- applies through a participating school that Maple has verified as an examination centre (network_exam_centres);
-- the school reviews the application, books the learner in for physical verification and records the official
-- outcome. Three things are kept apart everywhere: the learner's preliminary application, the school's
-- acceptance, and official registration, which needs evidence from an authorised source. Maple has no UNEB
-- integration: the school enters UNEB's confirmation (e.g. the candidate's index number or registration
-- receipt). Registering for an examination never enrols a learner at the school.

-- The examinations Maple knows of.
CREATE TABLE national_exam_types (
    code text PRIMARY KEY CHECK (code ~ '^[A-Z]{2,8}$'),
    board text NOT NULL,
    name text NOT NULL,
    level text NOT NULL,
    sort smallint NOT NULL DEFAULT 0
);
INSERT INTO national_exam_types (code, board, name, level, sort) VALUES
    ('PLE', 'UNEB', 'Primary Leaving Examination', 'Primary', 1),
    ('UCE', 'UNEB', 'Uganda Certificate of Education', 'O-Level', 2),
    ('UACE', 'UNEB', 'Uganda Advanced Certificate of Education', 'A-Level', 3);

-- What a sitting asks of a candidate, as Maple's administrators verified it against the board's published notice:
-- the registration window, the board's fee, who may register and the documents a centre needs. Each change is a
-- new version; an application keeps the version it was made under.
CREATE TABLE national_exam_requirements (
    id bigserial PRIMARY KEY,
    exam_code text NOT NULL REFERENCES national_exam_types (code),
    exam_year smallint NOT NULL CHECK (exam_year BETWEEN 2020 AND 2100),
    candidate_category text NOT NULL CHECK (candidate_category IN ('private', 'school', 'resit')),
    version integer NOT NULL CHECK (version >= 1),
    opens_on date NOT NULL,
    closes_on date NOT NULL,
    late_closes_on date,
    late_surcharge_pct smallint NOT NULL DEFAULT 0 CHECK (late_surcharge_pct BETWEEN 0 AND 200),
    board_fee_ugx bigint NOT NULL CHECK (board_fee_ugx >= 0),
    eligibility text[] NOT NULL DEFAULT '{}',
    documents jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(documents) = 'array'),
    guardian_required boolean NOT NULL DEFAULT false,
    source_url text NOT NULL CHECK (source_url ~ '^https://'),
    verified_on date NOT NULL,
    verified_by bigint NOT NULL REFERENCES accounts_user (id),
    active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    CHECK (closes_on >= opens_on),
    CHECK (late_closes_on IS NULL OR late_closes_on >= closes_on),
    UNIQUE (exam_code, exam_year, candidate_category, version)
);
CREATE UNIQUE INDEX national_exam_requirements_live ON national_exam_requirements (exam_code, exam_year, candidate_category) WHERE active;

-- What a verified centre offers for a sitting: how many candidates it takes from Maple, and its own approved
-- charge on top of the board's fee.
CREATE TABLE exam_centre_offers (
    school_id bigint NOT NULL REFERENCES network_exam_centres (school_id) ON DELETE CASCADE,
    exam_code text NOT NULL REFERENCES national_exam_types (code),
    exam_year smallint NOT NULL,
    capacity integer NOT NULL CHECK (capacity >= 0),
    centre_charge_ugx bigint NOT NULL DEFAULT 0 CHECK (centre_charge_ugx >= 0),
    register_by date,
    updated_by bigint NOT NULL REFERENCES accounts_user (id),
    updated_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (school_id, exam_code, exam_year)
);

-- The times a centre sees candidates in person to check their original documents.
CREATE TABLE exam_appointment_slots (
    id bigserial PRIMARY KEY,
    school_id bigint NOT NULL REFERENCES network_exam_centres (school_id) ON DELETE CASCADE,
    starts_at timestamptz NOT NULL,
    ends_at timestamptz NOT NULL,
    places integer NOT NULL CHECK (places BETWEEN 1 AND 500),
    location text NOT NULL,
    office text NOT NULL DEFAULT '',
    created_by bigint NOT NULL REFERENCES accounts_user (id),
    created_at timestamptz NOT NULL DEFAULT now(),
    CHECK (ends_at > starts_at)
);
CREATE INDEX exam_appointment_slots_school_idx ON exam_appointment_slots (school_id, starts_at);

CREATE TABLE exam_registration_applications (
    id bigserial PRIMARY KEY,
    learner_id bigint NOT NULL REFERENCES accounts_user (id),
    school_id bigint NOT NULL REFERENCES network_exam_centres (school_id),
    exam_code text NOT NULL REFERENCES national_exam_types (code),
    exam_year smallint NOT NULL,
    requirement_id bigint NOT NULL REFERENCES national_exam_requirements (id),
    status text NOT NULL DEFAULT 'draft' CHECK (status IN (
        'draft', 'submitted', 'under_review', 'info_required', 'returned', 'accepted', 'appointment_scheduled',
        'verification_completed', 'official_pending', 'official_confirmed',
        'rejected', 'withdrawn', 'appointment_missed', 'expired', 'waitlisted', 'unsuccessful')),
    draft_step text NOT NULL DEFAULT 'exam',
    personal jsonb NOT NULL DEFAULT '{}'::jsonb,
    academic jsonb NOT NULL DEFAULT '{}'::jsonb,
    subjects text[] NOT NULL DEFAULT '{}',
    guardian jsonb NOT NULL DEFAULT '{}'::jsonb,
    school_note text NOT NULL DEFAULT '',
    slot_id bigint REFERENCES exam_appointment_slots (id),
    submitted_at timestamptz,
    -- Official registration: who at the school recorded it, and the evidence from the board.
    evidence_kind text CHECK (evidence_kind IN ('index_number', 'registration_receipt', 'board_letter')),
    evidence_ref text,
    evidence_document_id bigint,
    confirmed_by bigint REFERENCES accounts_user (id),
    confirmed_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CHECK (status <> 'official_confirmed' OR (evidence_kind IS NOT NULL AND length(btrim(evidence_ref)) > 0
        AND confirmed_by IS NOT NULL AND confirmed_at IS NOT NULL)),
    CHECK (status <> 'appointment_scheduled' OR slot_id IS NOT NULL)
);
-- One live application per learner, examination and year.
CREATE UNIQUE INDEX exam_registration_applications_live ON exam_registration_applications (learner_id, exam_code, exam_year)
    WHERE status NOT IN ('rejected', 'withdrawn', 'expired', 'unsuccessful');
CREATE INDEX exam_registration_applications_school_idx ON exam_registration_applications (school_id, status);

-- The documents a learner sent. A replacement keeps the earlier one, marked replaced.
CREATE TABLE exam_application_documents (
    id bigserial PRIMARY KEY,
    application_id bigint NOT NULL REFERENCES exam_registration_applications (id) ON DELETE CASCADE,
    doc_key text NOT NULL,
    file_name text NOT NULL,
    mime_type text NOT NULL,
    size_bytes integer NOT NULL CHECK (size_bytes > 0),
    blob_key text NOT NULL UNIQUE,
    status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'rejected', 'replaced')),
    review_note text NOT NULL DEFAULT '',
    reviewed_by bigint REFERENCES accounts_user (id),
    uploaded_by bigint NOT NULL REFERENCES accounts_user (id),
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX exam_application_documents_app_idx ON exam_application_documents (application_id, doc_key);
ALTER TABLE exam_registration_applications
    ADD CONSTRAINT exam_registration_applications_evidence_fk FOREIGN KEY (evidence_document_id) REFERENCES exam_application_documents (id);

-- Every change of status, who made it and why: the timeline both sides read.
CREATE TABLE exam_application_events (
    id bigserial PRIMARY KEY,
    application_id bigint NOT NULL REFERENCES exam_registration_applications (id) ON DELETE CASCADE,
    from_status text,
    to_status text NOT NULL,
    actor_id bigint NOT NULL REFERENCES accounts_user (id),
    note text NOT NULL DEFAULT '',
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX exam_application_events_app_idx ON exam_application_events (application_id, id);

-- +goose Down
ALTER TABLE exam_registration_applications DROP CONSTRAINT exam_registration_applications_evidence_fk;
DROP TABLE exam_application_events;
DROP TABLE exam_application_documents;
DROP TABLE exam_registration_applications;
DROP TABLE exam_appointment_slots;
DROP TABLE exam_centre_offers;
DROP TABLE national_exam_requirements;
DROP TABLE national_exam_types;
