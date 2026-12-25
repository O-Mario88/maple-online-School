-- +goose Up
-- A study squad as its teacher runs it (Edwin's Study Squad Management specification of 24 December 2026).
--
-- Its chat starts closed and is opened, paused and closed by the teacher: "Squad chat should remain closed by default
-- until the teacher completes the required setup." So every squad made before this has its chat closed too. The
-- moderator is who answers for the chat; while there is none, or they no longer look after the squad, no learner
-- writes. A squad also has what it is for: a topic, outcomes, an objective, its size, dates and rules.
ALTER TABLE study_squads
    ADD COLUMN topic_id         bigint  REFERENCES curriculum_topic(id) ON DELETE SET NULL,
    ADD COLUMN description      text    NOT NULL DEFAULT '' CHECK (length(description) <= 500),
    ADD COLUMN objective        text    NOT NULL DEFAULT '' CHECK (length(objective) <= 500),
    ADD COLUMN rules            text    NOT NULL DEFAULT '' CHECK (length(rules) <= 2000),
    ADD COLUMN max_members      int     NOT NULL DEFAULT 12 CHECK (max_members BETWEEN 2 AND 60),
    ADD COLUMN starts_on        date,
    ADD COLUMN ends_on          date,
    ADD COLUMN co_moderator_id  bigint  REFERENCES accounts_user(id) ON DELETE SET NULL,
    ADD COLUMN moderator_id     bigint  REFERENCES accounts_user(id) ON DELETE SET NULL,
    ADD COLUMN allow_files      boolean NOT NULL DEFAULT false,
    ADD COLUMN allow_video      boolean NOT NULL DEFAULT false,
    ADD COLUMN allow_group_work boolean NOT NULL DEFAULT true,
    ADD COLUMN chat             text    NOT NULL DEFAULT 'closed' CHECK (chat IN ('open', 'paused', 'closed')),
    ADD COLUMN ended_at         timestamptz,
    ADD COLUMN ended_by         bigint  REFERENCES accounts_user(id) ON DELETE SET NULL,
    ADD CONSTRAINT study_squads_dates CHECK (ends_on IS NULL OR starts_on IS NULL OR ends_on > starts_on),
    ADD CONSTRAINT study_squads_ended_is_closed CHECK (ended_at IS NULL OR chat = 'closed');
-- A squad that already has more learners keeps them.
UPDATE study_squads s SET max_members = LEAST(60, n.members)
  FROM (SELECT squad_id, count(*)::int AS members FROM study_squad_members WHERE removed_at IS NULL GROUP BY squad_id) n
 WHERE n.squad_id = s.id AND n.members > 12;
CREATE INDEX study_squads_co_moderator ON study_squads (co_moderator_id) WHERE co_moderator_id IS NOT NULL;

-- The curriculum's own outcomes the squad works towards.
CREATE TABLE study_squad_outcomes (
    squad_id      bigint NOT NULL REFERENCES study_squads(id) ON DELETE CASCADE,
    competency_id bigint NOT NULL REFERENCES curriculum_topiccompetency(id) ON DELETE CASCADE,
    PRIMARY KEY (squad_id, competency_id)
);

-- What a member looks after in the squad, and the last day they may not write.
ALTER TABLE study_squad_members
    ADD COLUMN role        text NOT NULL DEFAULT ''
        CHECK (role IN ('', 'Coordinator', 'Researcher', 'Analyst', 'Presenter', 'Reviewer')),
    ADD COLUMN muted_until date;

-- What happened in a squad, for the people who look after it ("Review membership changes and moderation decisions").
-- The reason a member of staff gave is kept here and nowhere else: the school's own activity log carries none.
CREATE TABLE study_squad_events (
    id         bigint      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    squad_id   bigint      NOT NULL REFERENCES study_squads(id) ON DELETE CASCADE,
    at         timestamptz NOT NULL DEFAULT now(),
    actor_id   bigint      REFERENCES accounts_user(id) ON DELETE SET NULL,
    kind       text        NOT NULL CHECK (kind IN ('squad_created', 'squad_ended', 'settings_changed', 'member_added',
                   'member_removed', 'member_muted', 'member_unmuted', 'chat_opened', 'chat_paused', 'chat_closed',
                   'message_removed', 'message_restored', 'case_decided', 'file_shared', 'task_assigned',
                   'task_submitted', 'session_ended')),
    learner_id bigint      REFERENCES accounts_user(id) ON DELETE SET NULL,
    from_chat  text        CHECK (from_chat IN ('open', 'paused', 'closed')),
    to_chat    text        CHECK (to_chat IN ('open', 'paused', 'closed')),
    reason     text        NOT NULL DEFAULT '' CHECK (length(reason) <= 300)
);
CREATE INDEX study_squad_events_squad ON study_squad_events (squad_id, at DESC);
CREATE INDEX study_squad_events_learner ON study_squad_events (learner_id) WHERE learner_id IS NOT NULL;
-- Missed when follow-up plans were made (00382): a learner's own plans are read by learner.
CREATE INDEX activity_follow_up_plans_learner ON activity_follow_up_plans (learner_id);

-- A squad that has ended is nobody's squad today; its messages, work and log are kept.
CREATE OR REPLACE VIEW study_squad_standing_members AS
SELECT m.squad_id, m.user_id, m.member_key, m.display_name, m.avatar_asset, m.week_score, m.month_score,
       m.goal_contribution, m.sort_order, m.joined_at
  FROM study_squad_members m
  JOIN study_squads s ON s.id = m.squad_id
 WHERE m.removed_at IS NULL
   AND s.ended_at IS NULL
   AND (s.class_id IS NULL
        OR EXISTS (SELECT 1 FROM classes_classenrollment e
                    WHERE e.enrolled_class_id = s.class_id AND e.student_id = m.user_id AND e.status = 'active'));

-- +goose Down
CREATE OR REPLACE VIEW study_squad_standing_members AS
SELECT m.squad_id, m.user_id, m.member_key, m.display_name, m.avatar_asset, m.week_score, m.month_score,
       m.goal_contribution, m.sort_order, m.joined_at
  FROM study_squad_members m
  JOIN study_squads s ON s.id = m.squad_id
 WHERE m.removed_at IS NULL
   AND (s.class_id IS NULL
        OR EXISTS (SELECT 1 FROM classes_classenrollment e
                    WHERE e.enrolled_class_id = s.class_id AND e.student_id = m.user_id AND e.status = 'active'));
DROP INDEX activity_follow_up_plans_learner;
DROP TABLE study_squad_events;
ALTER TABLE study_squad_members DROP COLUMN muted_until, DROP COLUMN role;
DROP TABLE study_squad_outcomes;
ALTER TABLE study_squads
    DROP CONSTRAINT study_squads_ended_is_closed, DROP CONSTRAINT study_squads_dates,
    DROP COLUMN ended_by, DROP COLUMN ended_at, DROP COLUMN chat, DROP COLUMN allow_group_work, DROP COLUMN allow_video,
    DROP COLUMN allow_files, DROP COLUMN moderator_id, DROP COLUMN co_moderator_id, DROP COLUMN ends_on,
    DROP COLUMN starts_on, DROP COLUMN max_members, DROP COLUMN rules, DROP COLUMN objective, DROP COLUMN description,
    DROP COLUMN topic_id;
