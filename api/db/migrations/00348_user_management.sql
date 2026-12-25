-- +goose Up
-- Maple Command › Users & Growth › User Management (Edwin's references of 21 Dec 2026).

-- Signing someone out everywhere: tokens issued up to this moment stop working.
-- mfa_enabled_at stays empty until Maple offers two-step sign-in.
ALTER TABLE accounts_user
    ADD COLUMN tokens_from timestamptz,
    ADD COLUMN mfa_enabled_at timestamptz,
    ADD COLUMN suspended_at timestamptz,
    ADD COLUMN suspended_by bigint REFERENCES accounts_user (id) ON DELETE SET NULL,
    ADD COLUMN suspend_reason text NOT NULL DEFAULT '',
    ADD CONSTRAINT accounts_user_suspended CHECK (suspended_at IS NULL OR NOT is_active);

CREATE INDEX accounts_user_email_lower ON accounts_user (lower(email));
CREATE INDEX accounts_user_joined ON accounts_user (date_joined);
CREATE INDEX accounts_user_last_login ON accounts_user (last_login DESC NULLS LAST, id DESC);

-- Where a person is signed in: one row a device, carried from refresh token to refresh token.
CREATE TABLE identity_sessions (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id bigint NOT NULL REFERENCES accounts_user (id) ON DELETE CASCADE,
    refresh_id text NOT NULL UNIQUE,
    expires_at timestamptz NOT NULL,
    device text NOT NULL DEFAULT '',
    created_at timestamptz NOT NULL DEFAULT now(),
    seen_at timestamptz NOT NULL DEFAULT now(),
    ended_at timestamptz
);
CREATE INDEX identity_sessions_user ON identity_sessions (user_id, seen_at DESC);

-- An account someone should look at. It stays flagged until the review is recorded.
CREATE TABLE account_flags (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id bigint NOT NULL REFERENCES accounts_user (id) ON DELETE CASCADE,
    reason text NOT NULL CHECK (reason <> ''),
    raised_at timestamptz NOT NULL DEFAULT now(),
    raised_by bigint REFERENCES accounts_user (id) ON DELETE SET NULL,
    resolved_at timestamptz,
    resolved_by bigint REFERENCES accounts_user (id) ON DELETE SET NULL,
    outcome text NOT NULL DEFAULT '',
    CHECK (resolved_at IS NULL OR resolved_at >= raised_at)
);
CREATE UNIQUE INDEX account_flags_open ON account_flags (user_id) WHERE resolved_at IS NULL;
CREATE INDEX account_flags_raised ON account_flags (raised_at);

-- What happened to an account: sign-ins, and what Maple's admins did to it. The platform's own hash-chained log
-- (command_security_events) keeps the admins' actions too.
CREATE TABLE account_events (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id bigint NOT NULL REFERENCES accounts_user (id) ON DELETE CASCADE,
    at timestamptz NOT NULL DEFAULT now(),
    action text NOT NULL CHECK (action <> ''),
    detail text NOT NULL DEFAULT ''
);
CREATE INDEX account_events_user ON account_events (user_id, at DESC, id DESC);

-- Making someone a Maple admin, or no longer one, takes two admins: one asks and another decides.
CREATE TABLE admin_role_requests (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id bigint NOT NULL REFERENCES accounts_user (id) ON DELETE CASCADE,
    make_admin boolean NOT NULL,
    role_before text NOT NULL,
    reason text NOT NULL CHECK (reason <> ''),
    requested_by bigint NOT NULL REFERENCES accounts_user (id) ON DELETE CASCADE,
    requested_at timestamptz NOT NULL DEFAULT now(),
    decided_by bigint REFERENCES accounts_user (id) ON DELETE SET NULL,
    decided_at timestamptz,
    approved boolean,
    CHECK ((decided_at IS NULL) = (approved IS NULL)),
    CHECK (decided_by IS NULL OR decided_by <> requested_by OR NOT approved)
);
CREATE UNIQUE INDEX admin_role_requests_open ON admin_role_requests (user_id) WHERE decided_at IS NULL;

-- One visitor's way to an account, under a random id the app keeps for the visit: nothing about who or where they are.
-- stops are the steps they paused at for over half an hour; some came back.
CREATE TABLE signup_journeys (
    id uuid PRIMARY KEY,
    source text NOT NULL DEFAULT 'direct' CHECK (source IN ('direct', 'school_link', 'referral_code', 'search', 'other')),
    role text NOT NULL DEFAULT '' CHECK (role IN ('', 'student', 'teacher', 'parent', 'institution')),
    visited_at timestamptz NOT NULL DEFAULT now(),
    started_at timestamptz,
    completed_at timestamptz,
    activated_at timestamptz,
    step text NOT NULL DEFAULT '' CHECK (step IN ('', 'email_verification', 'class_choice', 'claim_code', 'guardian_consent')),
    step_at timestamptz,
    stops text[] NOT NULL DEFAULT '{}',
    user_id bigint REFERENCES accounts_user (id) ON DELETE SET NULL,
    CHECK (completed_at IS NULL OR started_at IS NOT NULL),
    CHECK (activated_at IS NULL OR completed_at IS NOT NULL)
);
CREATE INDEX signup_journeys_visited ON signup_journeys (visited_at);
CREATE UNIQUE INDEX signup_journeys_user ON signup_journeys (user_id) WHERE user_id IS NOT NULL;

-- An account is complete once its address is confirmed (by the emailed link, a new password or a Maple admin) and, for
-- a learner under 18, a parent or guardian has agreed. A step stood at for over half an hour is a stop.
-- +goose StatementBegin
CREATE FUNCTION move_signup_journey() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    UPDATE signup_journeys
    SET completed_at = CASE WHEN NEW.guardian_status <> 'pending' THEN now() END,
        step = CASE WHEN NEW.guardian_status = 'pending' THEN 'guardian_consent' ELSE '' END,
        step_at = now(), started_at = COALESCE(started_at, visited_at),
        stops = CASE WHEN step <> '' AND step_at < now() - interval '30 minutes' AND NOT step = ANY (stops)
                     THEN array_append(stops, step) ELSE stops END
    WHERE user_id = NEW.id AND completed_at IS NULL;
    RETURN NULL;
END $$;
-- +goose StatementEnd
CREATE TRIGGER accounts_user_confirmed AFTER UPDATE OF email_verified, guardian_status ON accounts_user
    FOR EACH ROW WHEN (NEW.email_verified AND (NOT OLD.email_verified OR (OLD.guardian_status = 'pending' AND NEW.guardian_status <> 'pending')))
    EXECUTE FUNCTION move_signup_journey();

-- Counts from before Maple kept the records they came from, added to what the records say. Each row is a number of
-- people (or an amount) on a day, with what is known about them; '' is not known.
CREATE TABLE growth_history (
    measure text NOT NULL,
    day date NOT NULL,
    role text NOT NULL DEFAULT '',
    country text NOT NULL DEFAULT '',
    context text NOT NULL DEFAULT '' CHECK (context IN ('', 'school', 'independent')),
    source text NOT NULL DEFAULT '',
    plan text NOT NULL DEFAULT '',
    platform text NOT NULL DEFAULT '',
    curriculum text NOT NULL DEFAULT '',
    class_level text NOT NULL DEFAULT '',
    item text NOT NULL DEFAULT '',
    amount bigint NOT NULL CHECK (amount >= 0),
    PRIMARY KEY (measure, day, role, country, context, source, plan, platform, curriculum, class_level, item)
);

-- Every account as User Management lists it. Each column is worked out only when a query asks for it.
-- school_id: the first school they are an active member of, else one they are waiting to join, or for a guardian their
-- child's.
-- plan: premium (they pay), school (their school pays), trial (the free month after joining), else free.
CREATE VIEW account_directory AS
SELECT u.id, u.full_name::text AS full_name, u.email::text AS email, COALESCE(u.phone, '')::text AS phone,
       u.role::text AS role, u.country_code::text AS country, u.date_joined, u.last_login,
       CASE WHEN NOT u.is_active AND u.suspended_at IS NOT NULL THEN 'suspended'
            WHEN NOT u.is_active THEN 'deactivated'
            WHEN EXISTS (SELECT 1 FROM account_flags f WHERE f.user_id = u.id AND f.resolved_at IS NULL) THEN 'flagged'
            WHEN NOT u.email_verified OR u.guardian_status = 'pending' THEN 'pending'
            ELSE 'active' END AS status,
       COALESCE(
         (SELECT m.institution_id FROM institutions_institutionmembership m
          WHERE m.user_id = u.id AND m.status IN ('active', 'pending') ORDER BY m.status, m.joined_at, m.id LIMIT 1),
         (SELECT m.institution_id FROM accounts_parentprofile pp
            JOIN parent_portal_parentstudentlink l ON l.parent_profile_id = pp.id AND l.consent_status = 'approved'
            JOIN accounts_studentprofile sp ON sp.id = l.student_profile_id
            JOIN institutions_institutionmembership m ON m.user_id = sp.user_id AND m.status = 'active'
          WHERE pp.user_id = u.id ORDER BY m.joined_at, m.id LIMIT 1)) AS school_id,
       CASE WHEN EXISTS (SELECT 1 FROM access_subscriptions s
                         WHERE s.user_id = u.id AND s.paid_until >= (now() AT TIME ZONE 'Africa/Kampala')::date) THEN 'premium'
            WHEN u.role <> 'parent' AND EXISTS (SELECT 1 FROM institutions_institutionmembership m
                         JOIN access_subscriptions s ON s.school_id = m.institution_id
                         WHERE m.user_id = u.id AND m.status = 'active'
                           AND s.paid_until >= (now() AT TIME ZONE 'Africa/Kampala')::date) THEN 'school'
            WHEN u.role IN ('student', 'teacher', 'institution')
                 AND COALESCE((SELECT s.trial_start FROM access_subscriptions s WHERE s.user_id = u.id ORDER BY s.id LIMIT 1),
                              (u.date_joined AT TIME ZONE 'Africa/Kampala')::date) + interval '1 month'
                     > (now() AT TIME ZONE 'Africa/Kampala')::date THEN 'trial'
            ELSE 'free' END AS plan
FROM accounts_user u;

-- +goose Down
DROP VIEW account_directory;
DROP TRIGGER accounts_user_confirmed ON accounts_user;
DROP FUNCTION move_signup_journey();
DROP TABLE growth_history;
DROP TABLE signup_journeys;
DROP TABLE admin_role_requests;
DROP TABLE account_events;
DROP TABLE account_flags;
DROP TABLE identity_sessions;
DROP INDEX accounts_user_last_login;
DROP INDEX accounts_user_joined;
DROP INDEX accounts_user_email_lower;
ALTER TABLE accounts_user
    DROP CONSTRAINT accounts_user_suspended,
    DROP COLUMN suspend_reason,
    DROP COLUMN suspended_by,
    DROP COLUMN suspended_at,
    DROP COLUMN mfa_enabled_at,
    DROP COLUMN tokens_from;
