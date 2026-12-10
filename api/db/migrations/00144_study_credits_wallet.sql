-- +goose Up
-- Edwin's Study Credits wallet and capped payout specification (docs/maple-wallet-ledger-spec.md, 10 Dec 2026),
-- which supersedes the earlier wallet design: the wallet's accounts, the WALLET_TREASURY stream, and the parent
-- wallets with their balance and top-up caps enforced by the database.

ALTER TABLE chart_of_accounts DROP CONSTRAINT chart_of_accounts_entity_kind_check,
    ADD CONSTRAINT chart_of_accounts_entity_kind_check CHECK (entity_kind IN ('teacher', 'school', 'parent'));
ALTER TABLE journal_lines DROP CONSTRAINT journal_lines_entity_type_check,
    ADD CONSTRAINT journal_lines_entity_type_check CHECK (entity_type IN ('teacher', 'school', 'parent'));
ALTER TABLE journal_entries DROP CONSTRAINT journal_entries_revenue_stream_check,
    ADD CONSTRAINT journal_entries_revenue_stream_check
        CHECK (revenue_stream IN ('B2C_MARKETPLACE', 'B2B_INSTITUTIONAL', 'ADDON_TUTORING', 'WALLET_TREASURY', 'SETTLEMENT'));

INSERT INTO chart_of_accounts (code, name, account_type, currency, purpose, entity_kind) VALUES
    ('1005', 'Segregated Wallet Bank', 'asset', 'UGX', 'Restricted bank or mobile money account matching 2005 one to one', NULL),
    ('1155', 'Deferred Wallet Top-Up Fees', 'asset', 'UGX', 'Gateway fees embedded in unspent parent wallet balances', NULL),
    ('2005', 'Customer Wallet Liability', 'liability', 'UGX', 'Unspent parent Study Credits', 'parent'),
    ('5030', 'Unrecovered Refund Gateway Loss', 'expense', 'UGX', 'Gateway fees lost when refunding unspent wallet balances or tutoring', NULL);

-- One wallet for each paying account (a parent, or a learner who pays for themself). balance_ugx mirrors their 2005
-- balance and deferred_fee_ugx their share of 1155. Study Credits never move between people, are never withdrawn
-- as cash and earn no interest: there is nothing here that could do it.
CREATE TABLE wallet_accounts (
    holder_id        bigint      PRIMARY KEY REFERENCES accounts_user(id) ON DELETE RESTRICT,
    balance_ugx      bigint      NOT NULL DEFAULT 0,
    deferred_fee_ugx bigint      NOT NULL DEFAULT 0,
    updated_at       timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT chk_wallet_balance_bounds CHECK (balance_ugx >= 0 AND balance_ugx <= 500000),
    CONSTRAINT chk_deferred_fee_bounds CHECK (deferred_fee_ugx >= 0 AND deferred_fee_ugx <= balance_ugx)
);

-- Every top-up, once per provider payment. A holder tops up at most UGX 1,000,000 in any 30 days.
CREATE TABLE wallet_topups (
    id              bigint      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    holder_id       bigint      NOT NULL REFERENCES wallet_accounts(holder_id) ON DELETE RESTRICT,
    idempotency_key text        NOT NULL UNIQUE,
    method          text        NOT NULL,
    gross_ugx       bigint      NOT NULL CHECK (gross_ugx > 0),
    fee_ugx         bigint      NOT NULL CHECK (fee_ugx >= 0 AND fee_ugx < gross_ugx),
    topped_up_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX wallet_topups_holder ON wallet_topups (holder_id, topped_up_at);

-- +goose StatementBegin
CREATE FUNCTION wallet_topup_velocity() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    recent bigint;
BEGIN
    SELECT COALESCE(sum(gross_ugx), 0) INTO recent FROM wallet_topups
     WHERE holder_id = NEW.holder_id AND topped_up_at > NEW.topped_up_at - interval '30 days';
    IF recent + NEW.gross_ugx > 1000000 THEN
        RAISE EXCEPTION 'wallet % would top up UGX % in 30 days, over UGX 1,000,000', NEW.holder_id, recent + NEW.gross_ugx
            USING ERRCODE = '23514', CONSTRAINT = 'chk_wallet_topup_velocity';
    END IF;
    RETURN NEW;
END $$;
-- +goose StatementEnd
CREATE TRIGGER wallet_topup_velocity BEFORE INSERT ON wallet_topups FOR EACH ROW EXECUTE FUNCTION wallet_topup_velocity();

-- +goose Down
DROP TABLE wallet_topups;
DROP FUNCTION wallet_topup_velocity();
DROP TABLE wallet_accounts;
DELETE FROM chart_of_accounts WHERE code IN ('1005', '1155', '2005', '5030');
ALTER TABLE journal_entries DROP CONSTRAINT journal_entries_revenue_stream_check,
    ADD CONSTRAINT journal_entries_revenue_stream_check
        CHECK (revenue_stream IN ('B2C_MARKETPLACE', 'B2B_INSTITUTIONAL', 'ADDON_TUTORING', 'SETTLEMENT'));
ALTER TABLE journal_lines DROP CONSTRAINT journal_lines_entity_type_check,
    ADD CONSTRAINT journal_lines_entity_type_check CHECK (entity_type IN ('teacher', 'school'));
ALTER TABLE chart_of_accounts DROP CONSTRAINT chart_of_accounts_entity_kind_check,
    ADD CONSTRAINT chart_of_accounts_entity_kind_check CHECK (entity_kind IN ('teacher', 'school'));
