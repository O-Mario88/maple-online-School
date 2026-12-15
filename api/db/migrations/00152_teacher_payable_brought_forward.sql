-- +goose Up
-- Phase 23f: everything Maple owes a teacher lives in 2120. What their earnings records said they were owed before
-- the ledger is brought forward once against 3000 Opening Balances, and earnings and adjustments Maple Command types
-- in by hand post to 2120 against 5120. Neither a brought-forward balance nor an adjustment adds an earning to the
-- teacher's earnings page (the records already hold them); an earning typed in by hand adds it through the ledger.
INSERT INTO chart_of_accounts (code, name, account_type, currency, purpose, entity_kind) VALUES
    ('3000', 'Opening Balances', 'equity', 'UGX', 'Balances brought forward from before the ledger', NULL),
    ('5120', 'Teacher Earnings (recorded by hand)', 'expense', 'UGX', 'Earnings and adjustments Maple Command records for a teacher', NULL)
ON CONFLICT (code) DO NOTHING;

-- +goose StatementBegin
CREATE OR REPLACE FUNCTION teacher_earning_from_ledger() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    INSERT INTO teacher_earning_records (teacher_id, source_type, description, amount_minor, currency, status, earned_at, ledger_line_id)
    SELECT NEW.entity_id, 'marketplace_class', COALESCE(NULLIF(e.description, ''), 'Teaching earnings'), NEW.credit_minor, 'UGX',
           'completed', e.entry_date::timestamptz, NEW.id
    FROM journal_entries e
    WHERE e.id = NEW.entry_id AND e.source_type NOT IN ('teacher_brought_forward', 'teacher_adjustment')
      AND EXISTS (SELECT 1 FROM accounts_user u WHERE u.id = NEW.entity_id)
    ON CONFLICT (ledger_line_id) DO NOTHING;
    RETURN NULL;
END;
$$;
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
CREATE OR REPLACE FUNCTION teacher_earning_from_ledger() RETURNS trigger LANGUAGE plpgsql AS $$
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
DELETE FROM chart_of_accounts c WHERE c.code IN ('3000', '5120') AND NOT EXISTS (SELECT 1 FROM journal_lines l WHERE l.account_code = c.code);
