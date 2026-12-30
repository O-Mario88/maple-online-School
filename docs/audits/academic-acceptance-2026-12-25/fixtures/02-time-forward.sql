-- Fixture F2 (labelled): the audit can't wait ten days, so the independent check set for 4 Jan 2027 opens today.
-- It moves the date only. It writes no result, and running it twice changes nothing more.
UPDATE activity_follow_ups SET opens_at = date_trunc('day', now()), due_at = date_trunc('day', now()) + interval '7 days'
WHERE id = 11 AND source_attempt_id = 318 AND status = 'scheduled' AND opens_at > now();
