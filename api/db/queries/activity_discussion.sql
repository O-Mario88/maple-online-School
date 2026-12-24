-- A study squad's discussion of an activity (migration 00379): the squad's own messages that name the activity.

-- name: DiscussionMembers :many
-- Everyone in the squad today, by the name and picture the squad shows.
SELECT m.display_name::text AS name, m.avatar_asset::text AS photo
FROM study_squad_standing_members m
WHERE m.squad_id = sqlc.arg(squad)
ORDER BY m.sort_order, m.user_id;

-- name: DiscussionMessages :many
-- The discussion's latest messages a reader may be sent, oldest first (only the one named, when one is not 0): none
-- that was taken out or waits for a moderator, and none written for learners who have handed in unless the reader has. A member is named as
-- the squad names them, the class's teacher by their own name with the picture kept for them (their published
-- page's, else their account's).
SELECT latest.id, latest.parent_id, latest.sender_id, latest.from_staff, latest.pinned_at, latest.body, latest.created_at,
       latest.author, latest.face, latest.picture
FROM (
    SELECT g.id, coalesce(g.parent_id, 0)::bigint AS parent_id, coalesce(g.sender_user_id, 0)::bigint AS sender_id, g.from_staff,
           g.pinned_at, g.body, g.created_at,
           (CASE WHEN g.from_staff THEN coalesce(u.full_name, '') ELSE coalesce(mm.display_name, '') END)::text AS author,
           (CASE WHEN g.from_staff THEN '' ELSE coalesce(mm.avatar_asset, '') END)::text AS face,
           (CASE WHEN g.from_staff THEN coalesce(NULLIF(sf.avatar_asset, ''), NULLIF(u.photo_key, ''), '') ELSE '' END)::text AS picture
    FROM study_squad_messages g
    LEFT JOIN accounts_user u ON u.id = g.sender_user_id
    LEFT JOIN study_squad_members mm ON mm.squad_id = g.squad_id AND mm.user_id = g.sender_user_id
    LEFT JOIN teacher_storefronts sf ON sf.user_id = g.sender_user_id AND sf.published
    WHERE g.squad_id = sqlc.arg(squad) AND g.activity_id = sqlc.arg(activity) AND g.removed_at IS NULL AND g.held_at IS NULL
      AND (sqlc.arg(handed_in)::bool OR NOT g.after_hand_in)
      AND (sqlc.arg(one)::bigint = 0 OR g.id = sqlc.arg(one)::bigint)
    ORDER BY g.id DESC
    LIMIT sqlc.arg(shown)
) latest
ORDER BY latest.id;

-- name: DiscussionMessage :one
-- One message of the discussion that is still there: where its thread began, and whom it was written for.
SELECT g.id, coalesce(g.parent_id, 0)::bigint AS parent_id, g.after_hand_in, (g.pinned_at IS NOT NULL)::boolean AS pinned
FROM study_squad_messages g
WHERE g.id = sqlc.arg(id) AND g.squad_id = sqlc.arg(squad) AND g.activity_id = sqlc.arg(activity) AND g.removed_at IS NULL AND g.held_at IS NULL;

-- name: AddDiscussionMessage :one
INSERT INTO study_squad_messages (squad_id, sender_user_id, sender_key, time_label, body, activity_id, parent_id, from_staff,
                                  after_hand_in, pinned_at)
VALUES (sqlc.arg(squad), sqlc.arg(sender), sqlc.arg(sender_key), '', sqlc.arg(body), sqlc.arg(activity), sqlc.narg(parent_id),
        sqlc.arg(from_staff), sqlc.arg(after_hand_in), CASE WHEN sqlc.arg(pin)::bool THEN now() END)
RETURNING id;

-- name: UnpinDiscussion :exec
-- One message is pinned for those still working and one for those who have handed in: a new pin takes the place of
-- the one written for the same learners.
UPDATE study_squad_messages SET pinned_at = NULL
WHERE squad_id = sqlc.arg(squad) AND activity_id = sqlc.arg(activity) AND pinned_at IS NOT NULL
  AND after_hand_in = sqlc.arg(after_hand_in);

-- name: MemberKeyInSquad :one
-- The key a learner's messages carry in a squad they are in today.
SELECT m.member_key FROM study_squad_standing_members m WHERE m.squad_id = sqlc.arg(squad) AND m.user_id = sqlc.arg(learner);

-- name: TeachersDiscussionSquad :one
-- A squad whose class this teacher teaches, where the class reads the activity (its level and subject, and its
-- school's own or Maple's) and the activity has a discussion at all.
SELECT s.id, a.discussion
FROM study_squads s
JOIN classes_class c ON c.id = s.class_id
JOIN institutions_institutionsubject o ON o.id = c.institution_subject_id
JOIN learning_activities a ON a.id = sqlc.arg(activity)
WHERE s.id = sqlc.arg(squad) AND s.ended_at IS NULL AND c.teacher_id = sqlc.arg(teacher)
  AND a.class_level_id = c.class_level_id AND a.subject_id = o.subject_id
  AND (a.origin = 'maple' OR a.institution_id = c.institution_id)
  AND a.status = 'published' AND NOT a.follow_up_only AND a.kind = ANY(sqlc.arg(kinds)::text[]) AND a.discussion <> 'closed';
