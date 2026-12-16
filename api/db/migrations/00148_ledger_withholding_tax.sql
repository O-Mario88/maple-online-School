-- +goose Up
-- Withholding tax on teachers' payouts (Edwin, 10 Dec 2026): 6% of a payout above UGX 1,000,000, Uganda's rate for
-- a designated withholding agent, held in 2300 until it is paid to URA. Dated with the other ledger rates.
ALTER TABLE ledger_policy
    ADD COLUMN wht_bp            bigint NOT NULL DEFAULT 600 CHECK (wht_bp BETWEEN 0 AND 10000),
    ADD COLUMN wht_threshold_ugx bigint NOT NULL DEFAULT 1000000 CHECK (wht_threshold_ugx >= 0);

-- +goose Down
ALTER TABLE ledger_policy DROP COLUMN wht_threshold_ugx, DROP COLUMN wht_bp;
