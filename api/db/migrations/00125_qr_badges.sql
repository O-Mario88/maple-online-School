-- +goose Up
-- The QR Scanner (school admin › Scan): each person's badge at a school, and the times the school's day runs to.

-- A person's QR badge at a school. A badge with no row here is version 1 and in use. Reprinting a badge raises its
-- version, so the old one is refused; revoking it refuses every version until a new one is printed.
CREATE TABLE school_badges (
    school_id      bigint      NOT NULL REFERENCES institutions_institution(id) ON DELETE CASCADE,
    person_id      bigint      NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    version        integer     NOT NULL DEFAULT 1 CHECK (version >= 1),
    revoked_at     timestamptz,
    revoked_reason text        CHECK (revoked_reason IS NULL OR length(revoked_reason) BETWEEN 3 AND 200),
    revoked_by     bigint      REFERENCES accounts_user(id) ON DELETE SET NULL,
    updated_at     timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (school_id, person_id)
);

-- When a school's learners and staff are due at the gate, when learners may leave, and how many minutes late a lesson
-- may start before it counts as late (Kampala time). A school with no row keeps the defaults.
CREATE TABLE school_gate_hours (
    school_id     bigint   PRIMARY KEY REFERENCES institutions_institution(id) ON DELETE CASCADE,
    students_due  time     NOT NULL DEFAULT '07:30',
    staff_due     time     NOT NULL DEFAULT '07:30',
    dismissal     time     NOT NULL DEFAULT '16:30',
    grace_minutes smallint NOT NULL DEFAULT 5 CHECK (grace_minutes BETWEEN 0 AND 60)
);

-- +goose Down
DROP TABLE school_gate_hours;
DROP TABLE school_badges;
