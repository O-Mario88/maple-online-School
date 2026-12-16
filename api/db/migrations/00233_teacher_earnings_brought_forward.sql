-- +goose Up
-- What a teacher earned and was paid before Maple held their records, from teacher_brought_forward: earnings are
-- the measures 'earned' (before the months held) and 'earned:<source_type>' (a month's, by kind), and 'paid_out'
-- is what was paid before. The ledger's brought-forward balance, the teacher's earnings page and Maple Command's
-- teacher balances all count them through this view.
CREATE VIEW teacher_earnings_brought_forward AS
SELECT teacher_id,
       COALESCE(sum(amount) FILTER (WHERE measure = 'earned' OR measure LIKE 'earned:%'), 0)::bigint AS earned_minor,
       COALESCE(sum(amount) FILTER (WHERE measure = 'paid_out'), 0)::bigint AS paid_out_minor
FROM teacher_brought_forward
GROUP BY teacher_id;

-- +goose Down
DROP VIEW teacher_earnings_brought_forward;
