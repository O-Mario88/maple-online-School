-- +goose Up
-- What a parent or guardian allows when they agree on /consent (Edwin, 23 Dec 2026): the design's three switches.
--   video_off         the learner joins live classes with video off by default. Classes run on Microsoft Teams, where
--                     Maple can't switch a camera, so this is the family's wish, shown to the learner's teachers.
--   message_teachers  the learner may write to teachers; the API refuses their messages when it is off.
--   leaderboards      the learner's points appear on leaderboards; they are left off when it is off.
-- No row means no guardian has chosen, and nothing is narrowed. The choice is kept against the request it was made
-- on, which records the address the link went to; no name is asked.
CREATE TABLE guardian_permissions (
    learner_id         bigint      PRIMARY KEY REFERENCES accounts_user (id) ON DELETE CASCADE,
    video_off          boolean     NOT NULL,
    message_teachers   boolean     NOT NULL,
    leaderboards       boolean     NOT NULL,
    consent_request_id bigint      REFERENCES guardian_consent_requests (id) ON DELETE SET NULL,
    set_at             timestamptz NOT NULL DEFAULT now()
);

-- A parent who claims a learner is that learner's approval (Edwin, 23 Dec 2026): an approved link to a parent opens
-- the account of a learner still waiting for a guardian, however the link came to be approved.
-- +goose StatementBegin
CREATE FUNCTION approve_guardian_on_link() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    UPDATE accounts_user u SET guardian_status = 'approved'
    FROM accounts_studentprofile sp
    WHERE sp.id = NEW.student_profile_id AND u.id = sp.user_id AND u.guardian_status = 'pending';
    RETURN NULL;
END $$;
-- +goose StatementEnd
CREATE TRIGGER parent_link_approves_guardian AFTER INSERT OR UPDATE OF consent_status ON parent_portal_parentstudentlink
    FOR EACH ROW WHEN (NEW.consent_status = 'approved')
    EXECUTE FUNCTION approve_guardian_on_link();

-- Learners already claimed by a parent stop waiting too.
UPDATE accounts_user u SET guardian_status = 'approved'
FROM accounts_studentprofile sp
JOIN parent_portal_parentstudentlink l ON l.student_profile_id = sp.id AND l.consent_status = 'approved'
WHERE u.id = sp.user_id AND u.guardian_status = 'pending';

-- +goose Down
DROP TRIGGER parent_link_approves_guardian ON parent_portal_parentstudentlink;
DROP FUNCTION approve_guardian_on_link();
DROP TABLE guardian_permissions;
