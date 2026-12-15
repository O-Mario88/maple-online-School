-- +goose Up
-- The audit and withholding tax spec's accounts (Edwin's spec, 12 Dec 2026, section 2; phase 27c). 1008 ring-fences
-- the money owed to URA; 1610 and 1615 carry work-for-hire lesson buyouts, amortised over 36 months; 2300 is now
-- the resident 6% withholding and 2305 the non-resident 15% (or treaty) withholding; 2310, 2320, 6100 and 6110 carry
-- corporate income tax, current and deferred. 1615 is a contra-asset: an asset account with a credit balance.
INSERT INTO chart_of_accounts (code, name, account_type, currency, purpose, entity_kind) VALUES
    ('1008', 'Tax Reserve Bank', 'asset', 'UGX', 'Ring-fenced bank sub-account funded monthly for URA corporate tax and withholding tax', NULL),
    ('1610', 'Video Library', 'asset', 'UGX', 'Work-for-hire lesson buyouts, capitalised and amortised over 36 months', NULL),
    ('1615', 'Accumulated Amortisation — Video Library', 'asset', 'UGX', 'Contra-asset: monthly straight-line amortisation of 1610', NULL),
    ('2305', 'WHT Payable — Non-Resident', 'liability', 'UGX', 'Final withholding tax (15% or the treaty rate) from non-resident teachers', NULL),
    ('2310', 'Current Corporate Income Tax Payable', 'liability', 'UGX', 'Accrued corporate tax, settled by the month 6, month 12 and final returns', NULL),
    ('2320', 'Deferred Tax', 'liability', 'UGX', 'IAS 12 timing differences: a liability, or an asset when debit', NULL),
    ('6100', 'Current Income Tax Expense', 'expense', 'UGX', 'Monthly year-to-date corporate tax provision at 30% of chargeable income', NULL),
    ('6110', 'Deferred Income Tax Expense', 'expense', 'UGX', 'The period''s movement in 2320', NULL)
ON CONFLICT (code) DO NOTHING;

UPDATE chart_of_accounts SET name = 'WHT Payable — Resident',
    purpose = 'Creditable withholding tax (6%) from resident teachers, tutors and agencies'
WHERE code = '2300';

-- +goose Down
UPDATE chart_of_accounts SET name = 'Withholding Tax Payable', purpose = 'Tax withheld from independent contractor payouts'
WHERE code = '2300';
DELETE FROM chart_of_accounts WHERE code IN ('1008', '1610', '1615', '2305', '2310', '2320', '6100', '6110')
    AND NOT EXISTS (SELECT 1 FROM journal_lines WHERE account_code = chart_of_accounts.code);
