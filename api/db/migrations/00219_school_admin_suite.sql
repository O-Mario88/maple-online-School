-- +goose Up
-- Complete School Admin Suite: workspace modules + normalized operational tables
-- covering Attendance/Scan, Timetable, Report Cards, Library, Student Ledger,
-- Institutional Accounting (ERP, Chart of Accounts, Journals), Admissions, Growth,
-- School Profile, Subscription & Billing, and Onboarding Wizard.

CREATE TABLE IF NOT EXISTS school_admin_workspace_modules (
    institution_id BIGINT NOT NULL REFERENCES institutions_institution(id) ON DELETE CASCADE,
    module_key     TEXT NOT NULL CHECK (module_key IN (
        'attendance', 'timetable', 'report_cards', 'library',
        'ledger', 'accounting', 'admissions', 'growth',
        'profile', 'subscription', 'onboarding'
    )),
    payload_json   JSONB NOT NULL DEFAULT '{}'::jsonb,
    updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (institution_id, module_key)
);

CREATE TABLE IF NOT EXISTS school_admin_gate_scans (
    id             BIGSERIAL PRIMARY KEY,
    institution_id BIGINT NOT NULL REFERENCES institutions_institution(id) ON DELETE CASCADE,
    student_name   TEXT NOT NULL,
    class_label    TEXT NOT NULL DEFAULT '',
    scan_mode      TEXT NOT NULL DEFAULT 'Gate Entry' CHECK (scan_mode IN ('Gate Entry', 'Gate Exit', 'Lesson Check')),
    status         TEXT NOT NULL DEFAULT 'On time',
    badge_code     TEXT NOT NULL DEFAULT '',
    recorded_by    BIGINT REFERENCES accounts_user(id) ON DELETE SET NULL,
    scanned_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS school_admin_gate_scans_inst_idx
    ON school_admin_gate_scans (institution_id, scanned_at DESC);

CREATE TABLE IF NOT EXISTS school_timetable_slots (
    id             BIGSERIAL PRIMARY KEY,
    institution_id BIGINT NOT NULL REFERENCES institutions_institution(id) ON DELETE CASCADE,
    day_label      TEXT NOT NULL,
    time_label     TEXT NOT NULL,
    class_label    TEXT NOT NULL,
    subject        TEXT NOT NULL,
    teacher_name   TEXT NOT NULL,
    room           TEXT NOT NULL DEFAULT '',
    status         TEXT NOT NULL DEFAULT 'Scheduled',
    updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS school_timetable_slots_inst_idx
    ON school_timetable_slots (institution_id, day_label, id DESC);

CREATE TABLE IF NOT EXISTS school_report_card_approvals (
    id             BIGSERIAL PRIMARY KEY,
    institution_id BIGINT NOT NULL REFERENCES institutions_institution(id) ON DELETE CASCADE,
    student_name   TEXT NOT NULL,
    class_label    TEXT NOT NULL DEFAULT '',
    term_label     TEXT NOT NULL DEFAULT 'Term 2, 2026',
    status         TEXT NOT NULL DEFAULT 'Published' CHECK (status IN ('Draft', 'Moderated', 'Approved', 'Published')),
    decided_by     BIGINT REFERENCES accounts_user(id) ON DELETE SET NULL,
    updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS school_report_card_approvals_inst_idx
    ON school_report_card_approvals (institution_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS school_library_items (
    id             BIGSERIAL PRIMARY KEY,
    institution_id BIGINT NOT NULL REFERENCES institutions_institution(id) ON DELETE CASCADE,
    title          TEXT NOT NULL,
    subject        TEXT NOT NULL DEFAULT 'General',
    grade          TEXT NOT NULL DEFAULT 'All',
    kind           TEXT NOT NULL DEFAULT 'PDF',
    visibility     TEXT NOT NULL DEFAULT 'Private' CHECK (visibility IN ('Private', 'Network', 'Public')),
    folder_name    TEXT NOT NULL DEFAULT 'General',
    uploaded_by    BIGINT REFERENCES accounts_user(id) ON DELETE SET NULL,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS school_library_items_inst_idx
    ON school_library_items (institution_id, created_at DESC);

CREATE TABLE IF NOT EXISTS school_accounting_journals (
    id             BIGSERIAL PRIMARY KEY,
    institution_id BIGINT NOT NULL REFERENCES institutions_institution(id) ON DELETE CASCADE,
    entry_ref      TEXT NOT NULL,
    entry_date     TEXT NOT NULL,
    description    TEXT NOT NULL,
    debit_account  TEXT NOT NULL,
    credit_account TEXT NOT NULL,
    amount_ugx     BIGINT NOT NULL CHECK (amount_ugx > 0),
    status         TEXT NOT NULL DEFAULT 'Posted' CHECK (status IN ('Draft', 'Posted', 'Reversed')),
    created_by     BIGINT REFERENCES accounts_user(id) ON DELETE SET NULL,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS school_accounting_journals_inst_idx
    ON school_accounting_journals (institution_id, id DESC);

CREATE TABLE IF NOT EXISTS school_admissions_inquiries (
    id             BIGSERIAL PRIMARY KEY,
    institution_id BIGINT NOT NULL REFERENCES institutions_institution(id) ON DELETE CASCADE,
    applicant_name TEXT NOT NULL,
    grade_applying TEXT NOT NULL DEFAULT 'P4',
    parent_contact TEXT NOT NULL DEFAULT '',
    stage          TEXT NOT NULL DEFAULT 'Inquiry' CHECK (stage IN ('Inquiry', 'Application', 'Assessment', 'Offer', 'Enrolled')),
    source         TEXT NOT NULL DEFAULT 'School Network',
    notes          TEXT NOT NULL DEFAULT '',
    updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS school_admissions_inquiries_inst_idx
    ON school_admissions_inquiries (institution_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS school_public_profile_revisions (
    id             BIGSERIAL PRIMARY KEY,
    institution_id BIGINT NOT NULL REFERENCES institutions_institution(id) ON DELETE CASCADE,
    school_name    TEXT NOT NULL,
    motto          TEXT NOT NULL DEFAULT '',
    curriculum     TEXT NOT NULL DEFAULT 'UNEB',
    published      BOOLEAN NOT NULL DEFAULT FALSE,
    updated_by     BIGINT REFERENCES accounts_user(id) ON DELETE SET NULL,
    updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS school_public_profile_revisions_inst_idx
    ON school_public_profile_revisions (institution_id, id DESC);

-- +goose Down
DROP TABLE IF EXISTS school_public_profile_revisions;
DROP TABLE IF EXISTS school_admissions_inquiries;
DROP TABLE IF EXISTS school_accounting_journals;
DROP TABLE IF EXISTS school_library_items;
DROP TABLE IF EXISTS school_report_card_approvals;
DROP TABLE IF EXISTS school_timetable_slots;
DROP TABLE IF EXISTS school_admin_gate_scans;
DROP TABLE IF EXISTS school_admin_workspace_modules;
