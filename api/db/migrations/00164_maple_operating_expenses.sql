-- +goose Up
-- Maple's running costs reach its ledger (phase 27j). Corporate tax is worked out from profit before tax, so each bill
-- Maple Command pays (maple_expenses) is posted when it is paid: Dr its category's expense account, Cr 1000. One
-- account per category the bills already use.
INSERT INTO chart_of_accounts (code, name, account_type, currency, purpose, entity_kind) VALUES
    ('5400', 'Cloud & Infrastructure', 'expense', 'UGX', 'Hosting, storage, bandwidth and video delivery', NULL),
    ('5410', 'Software & AI', 'expense', 'UGX', 'Software subscriptions and AI services', NULL),
    ('5420', 'Salaries & Benefits', 'expense', 'UGX', 'Maple staff pay and benefits paid as bills', NULL),
    ('5430', 'Marketing & Growth', 'expense', 'UGX', 'Advertising, campaigns and growth spending', NULL),
    ('5440', 'Contractors & Services', 'expense', 'UGX', 'Contractors and professional services', NULL),
    ('5450', 'Admin & Operations', 'expense', 'UGX', 'Office, administration and other running costs', NULL)
ON CONFLICT (code) DO NOTHING;

-- +goose Down
DELETE FROM chart_of_accounts WHERE code IN ('5400', '5410', '5420', '5430', '5440', '5450')
    AND NOT EXISTS (SELECT 1 FROM journal_lines WHERE account_code IN ('5400', '5410', '5420', '5430', '5440', '5450'));
