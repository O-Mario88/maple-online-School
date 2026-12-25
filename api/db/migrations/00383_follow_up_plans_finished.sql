-- +goose Up
-- A follow-up plan with nothing left to be done gives way to the next one (Edwin's marking workspace of 24 December
-- 2026, section 10): once every thing to study and the unseen task are done or called off, the teacher may plan
-- again, and the first plan is kept as finished. Until now only a cancelled plan made room for another, so a plan
-- whose last item was called off on its own stood in the way for good.
ALTER TABLE activity_follow_up_plans DROP CONSTRAINT activity_follow_up_plans_status_check;
ALTER TABLE activity_follow_up_plans ADD CONSTRAINT activity_follow_up_plans_status_check
    CHECK (status IN ('draft', 'scheduled', 'cancelled', 'finished'));

-- One plan stands for a piece of work; cancelled and finished ones are history.
DROP INDEX activity_follow_up_plans_live;
CREATE UNIQUE INDEX activity_follow_up_plans_live ON activity_follow_up_plans (source_attempt_id) WHERE status IN ('draft', 'scheduled');

-- +goose Down
DROP INDEX activity_follow_up_plans_live;
-- A finished plan was a scheduled one with nothing left to do. Where a later plan stands for the same work it cannot
-- go back to scheduled, so it is kept as cancelled with the reason said.
UPDATE activity_follow_up_plans SET status = 'cancelled', cancelled_at = COALESCE(cancelled_at, updated_at),
       cancel_reason = 'Finished: nothing was left to be done.'
WHERE status = 'finished';
ALTER TABLE activity_follow_up_plans DROP CONSTRAINT activity_follow_up_plans_status_check;
ALTER TABLE activity_follow_up_plans ADD CONSTRAINT activity_follow_up_plans_status_check
    CHECK (status IN ('draft', 'scheduled', 'cancelled'));
CREATE UNIQUE INDEX activity_follow_up_plans_live ON activity_follow_up_plans (source_attempt_id) WHERE status <> 'cancelled';
