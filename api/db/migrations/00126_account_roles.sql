-- +goose Up
-- A school keeps its own chart of accounts. Maple posts fees, payments and bursaries to whichever of the school's
-- accounts holds each role, not to fixed codes, so a school's 5100 can be Teacher Salaries while its bursaries sit
-- elsewhere. Schools without their own chart keep Maple's default accounts, which carry the roles.
ALTER TABLE fin_accounts ADD COLUMN role text
    CHECK (role IN ('cash', 'bank', 'mobile', 'card', 'receivable', 'fee_income', 'bursary'));
CREATE UNIQUE INDEX fin_accounts_role_idx ON fin_accounts (school_id, role) WHERE role IS NOT NULL;

UPDATE fin_accounts SET role = CASE code
    WHEN '1000' THEN 'cash' WHEN '1010' THEN 'bank' WHEN '1020' THEN 'mobile' WHEN '1030' THEN 'card'
    WHEN '1100' THEN 'receivable' WHEN '4000' THEN 'fee_income' WHEN '5100' THEN 'bursary' END
WHERE code IN ('1000', '1010', '1020', '1030', '1100', '4000', '5100');

-- +goose Down
DROP INDEX fin_accounts_role_idx;
ALTER TABLE fin_accounts DROP COLUMN role;
