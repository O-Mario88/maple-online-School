-- +goose Up
-- Maple Command › Trust & Safety: the teacher applications the AI reviewed (its eight results, summary and risk), the
-- cases on the other five tabs (subject quality, copyright, minor safeguarding, reported content and appeals) and
-- every decision an admin makes on either, with their name. The tiles and tab counts from before these records are
-- brought forward (maple_brought_forward, page "trust").

CREATE TABLE command_hub_applications (
    id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    ref           text        NOT NULL UNIQUE CHECK (ref ~ '^TCH-[0-9]{1,6}$'),
    app_id        text        NOT NULL CHECK (app_id ~ '^TCH-[0-9]{4}-[0-9]{4,6}$'),
    name          text        NOT NULL CHECK (length(name) BETWEEN 1 AND 120),
    email         text        NOT NULL DEFAULT '' CHECK (length(email) <= 200),
    flag          text        NOT NULL CHECK (flag ~ '^[A-Z]{2}$'),
    city          text        NOT NULL DEFAULT '' CHECK (length(city) <= 120),
    qualification text        NOT NULL DEFAULT '' CHECK (length(qualification) <= 120),
    subjects      text        NOT NULL DEFAULT '' CHECK (length(subjects) <= 200),
    risk          text        NOT NULL CHECK (risk IN ('Low', 'Medium', 'High')),
    status        text        NOT NULL CHECK (status IN ('ready', 'review', 'info', 'escalated', 'approved', 'rejected', 'blocked')),
    applied_at    timestamptz NOT NULL,
    -- How long after the application the AI finished its review.
    ai_minutes    integer     NOT NULL DEFAULT 0 CHECK (ai_minutes BETWEEN 0 AND 10080),
    photo_key     text        NOT NULL DEFAULT '',
    results       jsonb       NOT NULL CHECK (jsonb_typeof(results) = 'array'),
    ai_summary    text        NOT NULL DEFAULT '' CHECK (length(ai_summary) <= 1000),
    assigned_to   bigint      REFERENCES accounts_user(id) ON DELETE SET NULL,
    position      integer     NOT NULL DEFAULT 0,
    created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX command_hub_applications_status ON command_hub_applications (status, position);

CREATE TABLE command_hub_decisions (
    id             bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    application_id bigint      NOT NULL REFERENCES command_hub_applications(id) ON DELETE CASCADE,
    action         text        NOT NULL CHECK (action IN ('approve', 'reject', 'block', 'requestInfo', 'escalate', 'note', 'assign')),
    note           text        NOT NULL DEFAULT '' CHECK (length(note) <= 500),
    override       boolean     NOT NULL DEFAULT false,
    decided_by     bigint      REFERENCES accounts_user(id) ON DELETE SET NULL,
    by_name        text        NOT NULL DEFAULT '',
    decided_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX command_hub_decisions_application ON command_hub_decisions (application_id, id);

CREATE TABLE command_trust_cases (
    id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    ref         text        NOT NULL UNIQUE CHECK (ref ~ '^[A-Z]{2}-[0-9]{3,6}$'),
    tab         text        NOT NULL CHECK (tab IN ('Subject Quality', 'Copyright & IP', 'Minor Safeguarding', 'Reported Content', 'Appeals')),
    title       text        NOT NULL CHECK (length(title) BETWEEN 1 AND 200),
    owner       text        NOT NULL CHECK (length(owner) BETWEEN 1 AND 120),
    flag        text        NOT NULL CHECK (flag ~ '^[A-Z]{2}$'),
    signal      text        NOT NULL DEFAULT '' CHECK (length(signal) <= 200),
    risk        text        NOT NULL CHECK (risk IN ('Low', 'Medium', 'High')),
    reported_at timestamptz NOT NULL,
    status      text        NOT NULL CHECK (status IN ('Open', 'Needs Review', 'Under Investigation', 'Resolved', 'Removed', 'Upheld', 'Overturned')),
    ai          text        NOT NULL DEFAULT '' CHECK (length(ai) <= 1000),
    note        text        NOT NULL DEFAULT '' CHECK (length(note) <= 500),
    position    integer     NOT NULL DEFAULT 0
);
CREATE INDEX command_trust_cases_tab ON command_trust_cases (tab, position);

CREATE TABLE command_case_decisions (
    id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    case_id    bigint      NOT NULL REFERENCES command_trust_cases(id) ON DELETE CASCADE,
    action     text        NOT NULL CHECK (action IN ('remove', 'fix', 'dismiss', 'resolve', 'escalate', 'restrict', 'uphold', 'overturn', 'requestInfo')),
    note       text        NOT NULL DEFAULT '' CHECK (length(note) <= 500),
    decided_by bigint      REFERENCES accounts_user(id) ON DELETE SET NULL,
    by_name    text        NOT NULL DEFAULT '',
    decided_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX command_case_decisions_case ON command_case_decisions (case_id, id);

-- +goose Down
DROP TABLE command_case_decisions;
DROP TABLE command_trust_cases;
DROP TABLE command_hub_decisions;
DROP TABLE command_hub_applications;
