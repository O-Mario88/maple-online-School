-- +goose Up
-- Forbid an invoice's settled payments and bursary awards from exceeding total_minor (audit LP-001, LP-002).
-- A trigger, not a CHECK, so invoices already over-settled before this guard (PV-001's double-clicks) are
-- left as they are, with their real totals, and their staff fix them by reversing the duplicates. The
-- trigger checks only a row that adds settlement, so a reversal is never refused.
-- +goose StatementBegin
CREATE FUNCTION fin_check_invoice_settled() RETURNS trigger LANGUAGE plpgsql AS $$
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

CREATE TRIGGER fin_payments_balance_guard
    AFTER INSERT OR UPDATE OF status, amount_minor, invoice_id ON fin_payments
    FOR EACH ROW EXECUTE FUNCTION fin_check_invoice_settled();

CREATE TRIGGER fin_bursary_awards_balance_guard
    AFTER INSERT OR UPDATE OF amount_minor, invoice_id ON fin_bursary_awards
    FOR EACH ROW EXECUTE FUNCTION fin_check_invoice_settled();

-- +goose Down
DROP TRIGGER fin_bursary_awards_balance_guard ON fin_bursary_awards;
DROP TRIGGER fin_payments_balance_guard ON fin_payments;
DROP FUNCTION fin_check_invoice_settled();
