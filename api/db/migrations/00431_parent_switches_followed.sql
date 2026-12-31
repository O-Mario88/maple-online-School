-- +goose Up
-- A parent's switches in Settings were saved and read by nothing (fault A74). What Maple tells a parent about their child
-- now asks them first, and a photo of a class goes to families only when every learner whose parent said no is left out.

-- Whether a parent takes a notice of this kind: the switch it falls under is on, or it falls under none. Money, attendance,
-- family links, consent and safety have no switch, so they are always told.
-- +goose StatementBegin
CREATE FUNCTION parent_takes(parent bigint, notice text) RETURNS boolean LANGUAGE sql STABLE AS $$
    SELECT COALESCE((
        SELECT CASE
                 WHEN notice IN ('announcement', 'broadcast') THEN p.alert_announcements
                 WHEN notice IN ('assignment', 'reminder') THEN p.alert_reminders
                 WHEN notice IN ('grade', 'report_card', 'year_certificate') THEN p.alert_grades
                 WHEN notice IN ('message', 'teacher_message') THEN p.alert_messages
                 ELSE true
               END
        FROM parent_portal_preferences p WHERE p.user_id = parent), true)
$$;
-- +goose StatementEnd

-- Whether every parent approved for a learner lets the school share photos of them.
-- +goose StatementBegin
CREATE FUNCTION learner_photos_allowed(learner bigint) RETURNS boolean LANGUAGE sql STABLE AS $$
    SELECT NOT EXISTS (
        SELECT 1 FROM parent_portal_parentstudentlink l
        JOIN accounts_studentprofile sp ON sp.id = l.student_profile_id AND sp.user_id = learner
        JOIN accounts_parentprofile pp ON pp.id = l.parent_profile_id
        JOIN parent_portal_preferences p ON p.user_id = pp.user_id
        WHERE l.consent_status = 'approved' AND NOT p.allow_photos)
$$;
-- +goose StatementEnd

-- The learners the teacher said are not in the photo.
ALTER TABLE class_photos ADD COLUMN not_shown bigint[] NOT NULL DEFAULT '{}';

-- +goose Down
ALTER TABLE class_photos DROP COLUMN not_shown;
DROP FUNCTION learner_photos_allowed(bigint);
DROP FUNCTION parent_takes(bigint, text);
