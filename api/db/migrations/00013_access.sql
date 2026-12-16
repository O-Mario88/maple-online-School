-- +goose Up
-- The plans each kind of payer can buy (learners, teachers, schools), and each payer's free month
-- and plan. A payer without a subscription row is in the free month that started when they (or
-- their school) joined; the row is written when a trial is started on purpose or a plan is paid.
CREATE TABLE access_plans (
    id            text    PRIMARY KEY CHECK (id ~ '^[a-z0-9-]{2,40}$'),
    payer         text    NOT NULL CHECK (payer IN ('learner', 'teacher', 'school')),
    name          text    NOT NULL CHECK (length(name) BETWEEN 1 AND 80),
    short         text    NOT NULL DEFAULT '',
    tier          text    CHECK (tier IN ('basic', 'pro', 'premium')),
    -- For a school, per learner each month.
    monthly_minor bigint  NOT NULL CHECK (monthly_minor > 0),
    currency      char(3) NOT NULL DEFAULT 'UGX',
    blurb         text    NOT NULL DEFAULT '',
    features      text[]  NOT NULL DEFAULT '{}',
    icon          text    NOT NULL DEFAULT 'layers',
    -- A palette name the app maps to its colour (blue, warning, success).
    tint          text    NOT NULL DEFAULT 'blue',
    popular       boolean NOT NULL DEFAULT false,
    position      int     NOT NULL DEFAULT 0,
    active        boolean NOT NULL DEFAULT true
);

CREATE TABLE access_subscriptions (
    id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    payer       text   NOT NULL CHECK (payer IN ('learner', 'teacher', 'school')),
    user_id     bigint REFERENCES accounts_user(id),
    school_id   bigint REFERENCES institutions_institution(id),
    trial_start date   NOT NULL,
    plan_id     text   REFERENCES access_plans(id),
    paid_until  date,
    tier        text   CHECK (tier IN ('basic', 'pro', 'premium')),
    updated_at  timestamptz NOT NULL DEFAULT now(),
    -- A school's plan belongs to the school; a learner's or teacher's to the person.
    CHECK ((payer = 'school') = (school_id IS NOT NULL) AND (payer = 'school') = (user_id IS NULL))
);
CREATE UNIQUE INDEX access_subscriptions_person ON access_subscriptions (payer, user_id) WHERE user_id IS NOT NULL;
CREATE UNIQUE INDEX access_subscriptions_school ON access_subscriptions (school_id) WHERE school_id IS NOT NULL;

-- +goose Down
DROP TABLE access_subscriptions;
DROP TABLE access_plans;
