-- +goose Up
-- When each payment was entered, apart from the day the money was received (which a bursar can
-- back-date). A second identical cash or bank payment entered soon after the first is held for
-- confirmation (audit PV-001), and that needs the moment of entry.
ALTER TABLE fin_payments ADD COLUMN recorded_at timestamptz;
UPDATE fin_payments SET recorded_at = COALESCE(completed_at, created_at);
ALTER TABLE fin_payments ALTER COLUMN recorded_at SET DEFAULT now(), ALTER COLUMN recorded_at SET NOT NULL;
CREATE INDEX fin_payments_invoice_recorded ON fin_payments (invoice_id, recorded_at);

-- +goose Down
DROP INDEX fin_payments_invoice_recorded;
ALTER TABLE fin_payments DROP COLUMN recorded_at;
