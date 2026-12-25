-- +goose Up
-- School Connect mockup 20 (Edwin, 18 Dec 2026): a school invites the learners who took a step towards it to apply,
-- once for each intake year and always through Maple, never with their contact details.
CREATE TABLE school_prospect_invitations (
    id          bigint      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    school_id   bigint      NOT NULL REFERENCES institutions_institution(id) ON DELETE CASCADE,
    learner_id  bigint      NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    intake_year smallint    NOT NULL CHECK (intake_year BETWEEN 2000 AND 2100),
    invited_by  bigint      REFERENCES accounts_user(id) ON DELETE SET NULL,
    invited_at  timestamptz NOT NULL DEFAULT now(),
    UNIQUE (school_id, learner_id, intake_year)
);
CREATE INDEX school_prospect_invitations_learner ON school_prospect_invitations (learner_id);

-- What a school counted before Maple held its records, by the day it happened, so months still compare. independent is
-- how many of those enrolled came from independent learning; learners is the change in the school's roll.
CREATE TABLE school_recruitment_brought_forward (
    school_id   bigint  NOT NULL REFERENCES institutions_institution(id) ON DELETE CASCADE,
    day         date    NOT NULL,
    engaged     integer NOT NULL DEFAULT 0 CHECK (engaged >= 0),
    applied     integer NOT NULL DEFAULT 0 CHECK (applied >= 0),
    offered     integer NOT NULL DEFAULT 0 CHECK (offered >= 0),
    declined    integer NOT NULL DEFAULT 0 CHECK (declined >= 0),
    enrolled    integer NOT NULL DEFAULT 0 CHECK (enrolled >= 0),
    independent integer NOT NULL DEFAULT 0 CHECK (independent >= 0 AND independent <= enrolled),
    learners    integer NOT NULL DEFAULT 0,
    PRIMARY KEY (school_id, day)
);

-- +goose Down
DROP TABLE school_recruitment_brought_forward;
DROP TABLE school_prospect_invitations;
