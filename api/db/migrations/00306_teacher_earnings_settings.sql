-- +goose Up
-- A teacher's own Earnings settings (Edwin, 17 Dec 2026): the term earnings goal they set, and their payout
-- preferences. Auto-Withdraw asks Maple to pay out what is available each Friday, once (last_auto_withdraw_on).
CREATE TABLE teacher_earnings_settings (
    teacher_id            bigint PRIMARY KEY REFERENCES accounts_user(id) ON DELETE CASCADE,
    term_target_minor     bigint CHECK (term_target_minor IS NULL OR term_target_minor > 0),
    auto_withdraw         boolean NOT NULL DEFAULT false,
    payout_alerts         boolean NOT NULL DEFAULT true,
    escrow_alerts         boolean NOT NULL DEFAULT true,
    last_auto_withdraw_on date,
    updated_at            timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX teacher_earnings_settings_auto ON teacher_earnings_settings (teacher_id) WHERE auto_withdraw;

-- +goose Down
DROP TABLE teacher_earnings_settings;
