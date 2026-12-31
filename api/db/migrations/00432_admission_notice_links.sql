-- +goose Up
-- The notice of a school's answer to an application opened a page that never existed (fault A67). A learner's opens their
-- applications. A parent has no such page and the old notice doesn't say which school it was, so theirs opens the home page.
UPDATE inbox_notifications n SET link = CASE u.role WHEN 'student' THEN '/learn/applications?tab=admission' ELSE '/' END
FROM accounts_user u
WHERE u.id = n.user_id AND n.kind = 'school_admission' AND n.link = '/learn/schools/applications';

-- +goose Down
SELECT 1;
