-- +goose Up
-- A paper set to be sat alone against the clock and a squad's talk about it (audit of 24 December 2026, F-72 and S18).
-- While anybody in the squad has the paper to sit, or its solutions still wait for its due date, the squad's room takes
-- nothing about it, and what was written about it before is kept from learners. about is what a message's discussion is
-- about: what its first message points at.
ALTER TABLE study_squad_messages ADD COLUMN about text NOT NULL DEFAULT '' CHECK (length(about) <= 200);
WITH RECURSIVE threads AS (
    SELECT id, source_ref AS about FROM study_squad_messages WHERE parent_id IS NULL AND source_ref <> ''
    UNION ALL
    SELECT g.id, CASE WHEN t.about <> '' THEN t.about ELSE g.source_ref END FROM study_squad_messages g JOIN threads t ON g.parent_id = t.id
)
UPDATE study_squad_messages g SET about = t.about FROM threads t WHERE t.id = g.id;
UPDATE study_squad_messages SET about = source_ref WHERE about = '' AND source_ref <> '';

CREATE INDEX study_recommendations_timed ON study_recommendations (resource_ref) WHERE timed AND status = 'active';

-- The day squad which may talk about what a message is about, null when it may today. It is the day the solutions open;
-- where the teacher named no due date, it is infinity until everyone in the squad who has the paper has sat it.
-- +goose StatementBegin
CREATE FUNCTION study_squad_talk_opens(which bigint, about text) RETURNS date LANGUAGE sql STABLE AS $$
    SELECT max(CASE WHEN r.due_on IS NULL THEN 'infinity'::date ELSE r.due_on + 1 END)
      FROM practice_papers p
      JOIN study_recommendations r ON r.resource_ref = 'paper:' || p.id AND r.resource_kind = 'past_paper' AND r.timed AND r.status = 'active'
      JOIN study_recommendation_recipients rr ON rr.recommendation_id = r.id AND rr.state <> 'removed'
       AND (r.due_on >= (now() AT TIME ZONE 'Africa/Kampala')::date
            OR (r.due_on IS NULL AND rr.state <> 'attempted' AND rr.own_state <> 'attempted'))
      JOIN study_squad_standing_members m ON m.squad_id = which AND m.user_id = rr.learner_id
     WHERE about LIKE 'paper:%' AND p.board = split_part(substr(about, 7), '/', 1) AND p.subject = split_part(about, '/', 2)
       AND p.year::text = split_part(about, '/', 3)
$$;
-- +goose StatementEnd

-- +goose Down
DROP FUNCTION study_squad_talk_opens(bigint, text);
DROP INDEX study_recommendations_timed;
ALTER TABLE study_squad_messages DROP COLUMN about;
