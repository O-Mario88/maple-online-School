-- +goose Up
-- Voiding an invoice reverses its bursary awards instead of deleting them (audit LP-003), so the award's
-- history stays: it's kept with when it was reversed and the journal that reversed it. A reversed award
-- no longer credits the invoice or uses the bursary's budget.
ALTER TABLE fin_bursary_awards
    ADD COLUMN reversed_at timestamptz,
    ADD COLUMN reversal_journal_id bigint REFERENCES fin_journals(id);

-- The balance guard (00022) counts only awards still in force.
-- +goose StatementBegin
CREATE OR REPLACE FUNCTION fin_check_invoice_settled() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    inv_id bigint := NEW.invoice_id;
    tot    bigint;
    st     text;
    paid   bigint;
    cred   bigint;
BEGIN
    IF inv_id IS NULL THEN
        RETURN NULL;
    END IF;
    -- A payment that isn't successful settles nothing, so taking one off an invoice is always allowed.
    -- (Nested: PL/pgSQL reads NEW.status even behind a false AND, and awards have no status.)
    IF TG_TABLE_NAME = 'fin_payments' THEN
        IF NEW.status <> 'successful' THEN
            RETURN NULL;
        END IF;
    END IF;
    SELECT total_minor, status INTO tot, st FROM fin_invoices WHERE id = inv_id;
    IF NOT FOUND THEN
        RETURN NULL;
    END IF;
    SELECT COALESCE(sum(amount_minor), 0) INTO paid
    FROM fin_payments WHERE invoice_id = inv_id AND status = 'successful';
    SELECT COALESCE(sum(amount_minor), 0) INTO cred
    FROM fin_bursary_awards WHERE invoice_id = inv_id AND reversed_at IS NULL;
    IF st = 'void' AND (paid > 0 OR cred > 0) THEN
        RAISE EXCEPTION 'void invoice % cannot settle payments or awards', inv_id USING ERRCODE = '23514';
    END IF;
    IF paid + cred > tot THEN
        RAISE EXCEPTION 'invoice % settled % exceeds total %', inv_id, paid + cred, tot USING ERRCODE = '23514';
    END IF;
    RETURN NULL;
END;
$$;
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
CREATE OR REPLACE FUNCTION fin_check_invoice_settled() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    inv_id bigint := NEW.invoice_id;
    tot    bigint;
    st     text;
    paid   bigint;
    cred   bigint;
BEGIN
    IF inv_id IS NULL THEN
        RETURN NULL;
    END IF;
    IF TG_TABLE_NAME = 'fin_payments' THEN
        IF NEW.status <> 'successful' THEN
            RETURN NULL;
        END IF;
    END IF;
    SELECT total_minor, status INTO tot, st FROM fin_invoices WHERE id = inv_id;
    IF NOT FOUND THEN
        RETURN NULL;
    END IF;
    SELECT COALESCE(sum(amount_minor), 0) INTO paid
    FROM fin_payments WHERE invoice_id = inv_id AND status = 'successful';
    SELECT COALESCE(sum(amount_minor), 0) INTO cred
    FROM fin_bursary_awards WHERE invoice_id = inv_id;
    IF st = 'void' AND (paid > 0 OR cred > 0) THEN
        RAISE EXCEPTION 'void invoice % cannot settle payments or awards', inv_id USING ERRCODE = '23514';
    END IF;
    IF paid + cred > tot THEN
        RAISE EXCEPTION 'invoice % settled % exceeds total %', inv_id, paid + cred, tot USING ERRCODE = '23514';
    END IF;
    RETURN NULL;
END;
$$;
-- +goose StatementEnd

ALTER TABLE fin_bursary_awards
    DROP COLUMN reversal_journal_id,
    DROP COLUMN reversed_at;
