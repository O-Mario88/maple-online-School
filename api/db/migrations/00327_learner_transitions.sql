-- +goose Up
-- School Connect (Edwin's brief, 18 Dec 2026): a school decides the School Network applications sent to it, offers a
-- place and confirms the learner's enrolment; each confirmed move into a school is counted once.
ALTER TABLE network_applications DROP CONSTRAINT network_applications_status_check;
ALTER TABLE network_applications ADD CONSTRAINT network_applications_status_check
    CHECK (status IN ('started', 'submitted', 'admitted', 'declined', 'enrolled'));
ALTER TABLE network_applications
    ADD COLUMN decided_at   timestamptz,
    ADD COLUMN decided_by   bigint REFERENCES accounts_user(id) ON DELETE SET NULL,
    ADD COLUMN enrolled_at  timestamptz,
    ADD COLUMN school_note  text NOT NULL DEFAULT '' CHECK (length(school_note) <= 1000),
    ADD CONSTRAINT network_applications_decided CHECK (status IN ('started', 'submitted') OR decided_at IS NOT NULL),
    ADD CONSTRAINT network_applications_enrolled CHECK ((status = 'enrolled') = (enrolled_at IS NOT NULL));

-- A learner's confirmed move into a school: from independent learning (no school) or from another school. One per
-- learner, school and intake year, so confirming again never counts twice.
CREATE TABLE learner_transitions (
    id             bigint      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    learner_id     bigint      NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    school_id      bigint      NOT NULL REFERENCES institutions_institution(id) ON DELETE CASCADE,
    from_kind      text        NOT NULL CHECK (from_kind IN ('independent', 'school')),
    from_school_id bigint      REFERENCES institutions_institution(id) ON DELETE SET NULL,
    application_id bigint      REFERENCES network_applications(id) ON DELETE SET NULL,
    intake_year    smallint    NOT NULL CHECK (intake_year BETWEEN 2000 AND 2100),
    confirmed_by   bigint      REFERENCES accounts_user(id) ON DELETE SET NULL,
    confirmed_at   timestamptz NOT NULL DEFAULT now(),
    UNIQUE (learner_id, school_id, intake_year),
    CHECK (from_kind = 'school' OR from_school_id IS NULL)
);

CREATE INDEX learner_transitions_school ON learner_transitions (school_id, confirmed_at DESC);

-- +goose Down
DROP TABLE learner_transitions;
ALTER TABLE network_applications DROP CONSTRAINT network_applications_enrolled, DROP CONSTRAINT network_applications_decided,
    DROP COLUMN school_note, DROP COLUMN enrolled_at, DROP COLUMN decided_by, DROP COLUMN decided_at;
UPDATE network_applications SET status = 'submitted' WHERE status IN ('admitted', 'declined', 'enrolled');
ALTER TABLE network_applications DROP CONSTRAINT network_applications_status_check;
ALTER TABLE network_applications ADD CONSTRAINT network_applications_status_check CHECK (status IN ('started', 'submitted'));
