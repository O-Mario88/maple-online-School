-- +goose Up
-- Withholding tax by the teacher's verified profile (Edwin's audit and WHT spec, 12 Dec 2026, sections 4 and 7;
-- phase 27e). Edwin decided on 12 Dec 2026 that residents have 6% withheld from every payout, with no UGX 1,000,000
-- threshold: a new dated policy row, so earlier payouts keep the rule they were made under.
INSERT INTO ledger_policy (effective_from, momo_fee_bp, card_fee_bp, app_store_sbp_bp, app_store_standard_bp, async_pool_bp,
        live_pool_bp, tutor_share_bp, wht_bp, wht_threshold_ugx)
SELECT '2026-12-12', momo_fee_bp, card_fee_bp, app_store_sbp_bp, app_store_standard_bp, async_pool_bp, live_pool_bp,
       tutor_share_bp, 600, 0
FROM ledger_policy WHERE effective_from <= '2026-12-12' ORDER BY effective_from DESC LIMIT 1
ON CONFLICT (effective_from) DO NOTHING;

-- One row per payout's withholding, for the month's URA return: the payee as classified when paid, the
-- VAT-exclusive base, the rate and the amount, and the account it waits in. Rows never change, except to lock the
-- month (the 1st) and record the PRN and remittance (by the 15th) in phase 27g.
CREATE TABLE wht_ledgers (
    id                bigint      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    entry_key         text        NOT NULL UNIQUE REFERENCES journal_entries(idempotency_key),
    teacher_id        bigint      NOT NULL REFERENCES accounts_user(id),
    paid_on           date        NOT NULL,
    tax_month         date        NOT NULL CHECK (extract(day FROM tax_month) = 1),
    classification    text        NOT NULL CHECK (classification IN ('RESIDENT_INDIVIDUAL', 'RESIDENT_COMPANY', 'NON_RESIDENT', 'URA_WHT_EXEMPT')),
    tin               text        NOT NULL DEFAULT '',
    gross_ugx         bigint      NOT NULL CHECK (gross_ugx > 0),
    vat_ugx           bigint      NOT NULL DEFAULT 0 CHECK (vat_ugx >= 0),
    base_ugx          bigint      NOT NULL CHECK (base_ugx = gross_ugx - vat_ugx),
    rate_bp           integer     NOT NULL CHECK (rate_bp BETWEEN 0 AND 1500),
    wht_ugx           bigint      NOT NULL CHECK (wht_ugx >= 0 AND wht_ugx <= base_ugx),
    net_ugx           bigint      NOT NULL CHECK (net_ugx = gross_ugx - wht_ugx),
    account_code      text        NOT NULL CHECK (account_code IN ('2300', '2305')),
    locked_at         timestamptz,
    ura_prn           text,
    remitted_at       timestamptz,
    created_at        timestamptz NOT NULL DEFAULT now(),
    CHECK ((classification = 'NON_RESIDENT') = (account_code = '2305'))
);
CREATE INDEX wht_ledgers_month ON wht_ledgers (tax_month, account_code);
CREATE INDEX wht_ledgers_teacher ON wht_ledgers (teacher_id, tax_month);

-- +goose StatementBegin
CREATE FUNCTION wht_ledger_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        IF current_setting('maple.ledger_purge', true) = 'on' THEN
            RETURN OLD;
        END IF;
        RAISE EXCEPTION 'WHT ledger rows are never deleted' USING ERRCODE = '42501';
    END IF;
    IF (NEW.id, NEW.entry_key, NEW.teacher_id, NEW.paid_on, NEW.tax_month, NEW.classification, NEW.tin, NEW.gross_ugx,
        NEW.vat_ugx, NEW.base_ugx, NEW.rate_bp, NEW.wht_ugx, NEW.net_ugx, NEW.account_code, NEW.created_at)
       IS DISTINCT FROM (OLD.id, OLD.entry_key, OLD.teacher_id, OLD.paid_on, OLD.tax_month, OLD.classification, OLD.tin,
        OLD.gross_ugx, OLD.vat_ugx, OLD.base_ugx, OLD.rate_bp, OLD.wht_ugx, OLD.net_ugx, OLD.account_code, OLD.created_at) THEN
        RAISE EXCEPTION 'a WHT ledger row changes only to lock its month or record its remittance' USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
END;
$$;
-- +goose StatementEnd

CREATE TRIGGER wht_ledgers_guard BEFORE UPDATE OR DELETE ON wht_ledgers
    FOR EACH ROW EXECUTE FUNCTION wht_ledger_guard();

-- +goose Down
DROP TABLE wht_ledgers;
DROP FUNCTION wht_ledger_guard();
DELETE FROM ledger_policy WHERE effective_from = '2026-12-12';
