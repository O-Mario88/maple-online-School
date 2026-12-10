-- +goose Up
-- Phase 23f: what Maple's ledger owes a teacher in 2120 (a delivered tutoring session's share, a month's teacher
-- pool share) shows on the teacher's earnings page as a completed marketplace earning they may withdraw. Each 2120
-- credit for a teacher adds one earning record, linked to its line; a payout out of 2120 adds none. Earnings from
-- before the ledger stay as they were recorded.

ALTER TABLE teacher_earning_records
    ADD COLUMN ledger_line_id bigint UNIQUE REFERENCES journal_lines(id) ON DELETE CASCADE;

-- +goose StatementBegin
CREATE FUNCTION teacher_earning_from_ledger() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    INSERT INTO teacher_earning_records (teacher_id, source_type, description, amount_minor, currency, status, earned_at, ledger_line_id)
    SELECT NEW.entity_id, 'marketplace_class', COALESCE(NULLIF(e.description, ''), 'Teaching earnings'), NEW.credit_minor, 'UGX',
           'completed', e.entry_date::timestamptz, NEW.id
    FROM journal_entries e
    WHERE e.id = NEW.entry_id AND EXISTS (SELECT 1 FROM accounts_user u WHERE u.id = NEW.entity_id)
    ON CONFLICT (ledger_line_id) DO NOTHING;
    RETURN NULL;
END;
$$;
-- +goose StatementEnd

CREATE TRIGGER teacher_earning_from_ledger
    AFTER INSERT ON journal_lines
    FOR EACH ROW
    WHEN (NEW.account_code = '2120' AND NEW.credit_minor > 0 AND NEW.entity_type = 'teacher')
    EXECUTE FUNCTION teacher_earning_from_ledger();

-- +goose Down
DROP TRIGGER IF EXISTS teacher_earning_from_ledger ON journal_lines;
DROP FUNCTION IF EXISTS teacher_earning_from_ledger();
ALTER TABLE teacher_earning_records DROP COLUMN IF EXISTS ledger_line_id;
