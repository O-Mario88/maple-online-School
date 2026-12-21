-- +goose Up
-- Maple Command › Users & Growth › Retention (Edwin's references of 21 Dec 2026): two things the page is counted from
-- that Maple didn't keep.

-- Minutes the app was open and couldn't reach Maple, sent with the first report that got through.
ALTER TABLE user_activity_days ADD COLUMN missed_min smallint NOT NULL DEFAULT 0;

-- The day someone first paid for a plan of their own. A subscription only says when its present plan began.
CREATE TABLE account_first_payments (
    user_id bigint PRIMARY KEY REFERENCES accounts_user (id) ON DELETE CASCADE,
    paid_on date NOT NULL
);
CREATE INDEX account_first_payments_day ON account_first_payments (paid_on);

INSERT INTO account_first_payments (user_id, paid_on)
SELECT user_id, min(started_on) FROM access_subscriptions
WHERE user_id IS NOT NULL AND plan_id IS NOT NULL AND started_on IS NOT NULL GROUP BY user_id;

-- +goose StatementBegin
CREATE FUNCTION keep_first_payment() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    INSERT INTO account_first_payments (user_id, paid_on) VALUES (NEW.user_id, NEW.started_on) ON CONFLICT (user_id) DO NOTHING;
    RETURN NULL;
END $$;
-- +goose StatementEnd
CREATE TRIGGER access_subscriptions_first_payment AFTER INSERT OR UPDATE OF plan_id, started_on ON access_subscriptions
    FOR EACH ROW WHEN (NEW.user_id IS NOT NULL AND NEW.plan_id IS NOT NULL AND NEW.started_on IS NOT NULL)
    EXECUTE FUNCTION keep_first_payment();

-- +goose Down
DROP TRIGGER access_subscriptions_first_payment ON access_subscriptions;
DROP FUNCTION keep_first_payment;
DROP TABLE account_first_payments;
ALTER TABLE user_activity_days DROP COLUMN missed_min;
