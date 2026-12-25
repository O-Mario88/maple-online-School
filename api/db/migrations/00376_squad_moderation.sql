-- +goose Up
-- A class's teacher and its school's leaders look after the class's study squad (academic workflow audit of
-- 24 Dec 2026, F-57): they read it, take a message out of it, take a learner out of it and answer what a member
-- reports. Until now nobody but the learners could read a squad, "Moderated by" was a line of text and Report a
-- problem went nowhere.

-- A message a teacher or leader took out. The row and its text stay as the school's evidence; learners no longer
-- see it.
ALTER TABLE study_squad_messages
    ADD COLUMN removed_at     timestamptz,
    ADD COLUMN removed_by     bigint REFERENCES accounts_user(id) ON DELETE SET NULL,
    ADD COLUMN removed_reason text NOT NULL DEFAULT '' CHECK (length(removed_reason) <= 300);

-- A learner a teacher or leader took out of the squad. The row stays, so what they wrote keeps their name and they
-- cannot simply join again; putting them back clears these.
ALTER TABLE study_squad_members
    ADD COLUMN removed_at     timestamptz,
    ADD COLUMN removed_by     bigint REFERENCES accounts_user(id) ON DELETE SET NULL,
    ADD COLUMN removed_reason text NOT NULL DEFAULT '' CHECK (length(removed_reason) <= 300);

-- Who is in a squad today (00375), now also leaving out a learner who was taken out of it.
CREATE OR REPLACE VIEW study_squad_standing_members AS
SELECT m.squad_id, m.user_id, m.member_key, m.display_name, m.avatar_asset, m.week_score, m.month_score,
       m.goal_contribution, m.sort_order, m.joined_at
  FROM study_squad_members m
  JOIN study_squads s ON s.id = m.squad_id
 WHERE m.removed_at IS NULL
   AND (s.class_id IS NULL
        OR EXISTS (SELECT 1 FROM classes_classenrollment e
                    WHERE e.enrolled_class_id = s.class_id AND e.student_id = m.user_id AND e.status = 'active'));

-- What a member reports to the squad's teacher: a message, or the squad itself when message_id is null. Only the
-- class's teacher and the school's leaders read these; other members never do.
CREATE TABLE study_squad_reports (
    id          bigint      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    squad_id    bigint      NOT NULL REFERENCES study_squads(id) ON DELETE CASCADE,
    reporter_id bigint      NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    message_id  bigint      REFERENCES study_squad_messages(id) ON DELETE SET NULL,
    reason      text        NOT NULL CHECK (length(reason) BETWEEN 1 AND 500),
    created_at  timestamptz NOT NULL DEFAULT now(),
    resolved_at timestamptz,
    resolved_by bigint      REFERENCES accounts_user(id) ON DELETE SET NULL,
    resolution  text        NOT NULL DEFAULT '' CHECK (length(resolution) <= 300)
);
CREATE INDEX study_squad_reports_squad ON study_squad_reports (squad_id, created_at DESC);

-- +goose Down
DROP TABLE study_squad_reports;
CREATE OR REPLACE VIEW study_squad_standing_members AS
SELECT m.squad_id, m.user_id, m.member_key, m.display_name, m.avatar_asset, m.week_score, m.month_score,
       m.goal_contribution, m.sort_order, m.joined_at
  FROM study_squad_members m
  JOIN study_squads s ON s.id = m.squad_id
 WHERE s.class_id IS NULL
    OR EXISTS (SELECT 1 FROM classes_classenrollment e
                WHERE e.enrolled_class_id = s.class_id AND e.student_id = m.user_id AND e.status = 'active');
ALTER TABLE study_squad_members DROP COLUMN removed_reason, DROP COLUMN removed_by, DROP COLUMN removed_at;
ALTER TABLE study_squad_messages DROP COLUMN removed_reason, DROP COLUMN removed_by, DROP COLUMN removed_at;
