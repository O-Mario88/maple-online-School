-- +goose Up
-- A school's payment link for one invoice: sent to a family by WhatsApp, SMS or email and opened without signing
-- in, so whoever pays the fees can pay them. Only a hash of the token is kept, so the table can't be read back into
-- working links. A link lasts two weeks; the invoice it names decides what it shows and what it may take.
CREATE TABLE fin_pay_links (
    id         bigserial PRIMARY KEY,
    token_hash bytea       NOT NULL UNIQUE CHECK (octet_length(token_hash) = 32),
    invoice_id bigint      NOT NULL REFERENCES fin_invoices(id) ON DELETE CASCADE,
    issued_by  bigint      REFERENCES accounts_user(id) ON DELETE SET NULL,
    expires_at timestamptz NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    CHECK (expires_at > created_at)
);
CREATE INDEX fin_pay_links_invoice_idx ON fin_pay_links (invoice_id);

-- +goose Down
DROP TABLE fin_pay_links;
