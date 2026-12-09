-- +goose Up
-- Admissions & Leads (school admin › Admissions): the families who deliberately asked a school to contact them, as
-- inquiries moving through the school's admissions pipeline; the school's admissions campaigns on its School Network
-- profile; and a log of every export of inquiries, with its purpose.
--
-- An inquiry keeps the name and level the family gave and the contact details they left with Maple. Maple releases
-- those to the school only while the family's consent to this school stands, and only on the channels they allowed.
-- Nothing moves past New until the family authorises contact.
--
-- school_brought_forward holds a school's figures from before these records (the design's sample terms), per page,
-- measure and term, so the page's totals still add up: Maple counts its records and adds what was brought forward.

CREATE TABLE school_inquiries (
    id               bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    school_id        bigint      NOT NULL REFERENCES institutions_institution(id) ON DELETE CASCADE,
    ref              text        NOT NULL CHECK (ref ~ '^INQ-[0-9]{3,10}$'),
    family_id        bigint      REFERENCES accounts_user(id) ON DELETE SET NULL,
    name             text        NOT NULL CHECK (length(name) BETWEEN 1 AND 120),
    level            text        NOT NULL CHECK (length(level) BETWEEN 1 AND 60),
    program          text        NOT NULL DEFAULT '' CHECK (length(program) <= 60),
    stage            text        NOT NULL DEFAULT 'New' CHECK (stage IN ('New', 'Contact Authorized', 'Contacted', 'Interested',
                                                                         'Applied', 'Enrolled', 'Declined', 'Withdrawn', 'Closed')),
    phone            text        NOT NULL DEFAULT '' CHECK (length(phone) <= 40),
    email            text        NOT NULL DEFAULT '' CHECK (length(email) <= 254),
    consent_purpose  text        CHECK (length(consent_purpose) <= 200),
    consent_channels text[]      NOT NULL DEFAULT '{}' CHECK (consent_channels <@ ARRAY['phone', 'email']::text[]),
    consent_status   text        CHECK (consent_status IN ('granted', 'withdrawn')),
    consent_at       timestamptz,
    created_at       timestamptz NOT NULL DEFAULT now(),
    moved_at         timestamptz,
    moved_by         bigint      REFERENCES accounts_user(id) ON DELETE SET NULL,
    UNIQUE (school_id, ref),
    CHECK ((consent_status IS NULL) = (consent_at IS NULL)),
    CHECK (consent_status IS NULL OR consent_purpose IS NOT NULL)
);
CREATE INDEX school_inquiries_school ON school_inquiries (school_id, created_at DESC);

CREATE TABLE school_campaigns (
    id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    school_id    bigint      NOT NULL REFERENCES institutions_institution(id) ON DELETE CASCADE,
    title        text        NOT NULL CHECK (length(title) BETWEEN 1 AND 120),
    sub          text        NOT NULL DEFAULT '' CHECK (length(sub) <= 160),
    status       text        NOT NULL DEFAULT 'Scheduled' CHECK (status IN ('Active', 'Scheduled', 'Ended')),
    photo_key    text        CHECK (photo_key ~ '^[a-z0-9][a-z0-9/_.-]{0,200}$'),
    -- What the campaign has drawn on the School Network: people who viewed it, said they were interested, and applied.
    views        integer     NOT NULL DEFAULT 0 CHECK (views >= 0),
    interested   integer     NOT NULL DEFAULT 0 CHECK (interested >= 0),
    applications integer     NOT NULL DEFAULT 0 CHECK (applications >= 0),
    position     integer     NOT NULL DEFAULT 0,
    created_by   bigint      REFERENCES accounts_user(id) ON DELETE SET NULL,
    created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX school_campaigns_school ON school_campaigns (school_id, position, created_at DESC);

CREATE TABLE school_inquiry_exports (
    id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    school_id   bigint      NOT NULL REFERENCES institutions_institution(id) ON DELETE CASCADE,
    exported_by bigint      REFERENCES accounts_user(id) ON DELETE SET NULL,
    by_name     text        NOT NULL,
    purpose     text        NOT NULL CHECK (length(purpose) BETWEEN 3 AND 200),
    count       integer     NOT NULL CHECK (count >= 0),
    exported_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX school_inquiry_exports_school ON school_inquiry_exports (school_id, exported_at DESC);

CREATE TABLE school_brought_forward (
    school_id bigint NOT NULL REFERENCES institutions_institution(id) ON DELETE CASCADE,
    page      text   NOT NULL CHECK (page ~ '^[a-z][a-z-]{1,40}$'),
    measure   text   NOT NULL CHECK (measure ~ '^[a-z][A-Za-z_: -]{0,60}$'),
    term_id   bigint NOT NULL REFERENCES scheduling_academicterm(id) ON DELETE CASCADE,
    amount    bigint NOT NULL CHECK (amount >= 0),
    PRIMARY KEY (school_id, page, measure, term_id)
);

-- +goose Down
DROP TABLE school_brought_forward;
DROP TABLE school_inquiry_exports;
DROP TABLE school_campaigns;
DROP TABLE school_inquiries;
