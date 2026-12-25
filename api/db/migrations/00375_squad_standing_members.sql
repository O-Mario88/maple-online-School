-- +goose Up
-- Who is in a study squad today (academic workflow audit of 24 Dec 2026, F-58). A squad that belongs to a class is
-- open only to learners with an active place in that class: joining once is not a permanent right, so a learner who
-- is withdrawn or moved to another class is out of the squad from that moment, and back in it if the place returns.
-- A squad with no class (the sample squads) asks only for membership. Every read of a squad's members, and every
-- check that someone may read or write in a squad, goes through this view; study_squad_members stays the record of
-- who joined, so what a learner wrote as a member keeps their name.
CREATE VIEW study_squad_standing_members AS
SELECT m.squad_id, m.user_id, m.member_key, m.display_name, m.avatar_asset, m.week_score, m.month_score,
       m.goal_contribution, m.sort_order, m.joined_at
  FROM study_squad_members m
  JOIN study_squads s ON s.id = m.squad_id
 WHERE s.class_id IS NULL
    OR EXISTS (SELECT 1 FROM classes_classenrollment e
                WHERE e.enrolled_class_id = s.class_id AND e.student_id = m.user_id AND e.status = 'active');

-- +goose Down
DROP VIEW study_squad_standing_members;
