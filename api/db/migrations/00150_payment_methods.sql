-- +goose Up
-- The Billing page's Payment Methods (mobile/src/features/learner/billing): the mobile money numbers and cards a
-- parent or learner pays Maple with. A card is never typed into Maple: it is saved from the provider's secure page,
-- which hands back only its brand, last four digits, expiry and the provider's token for it.
CREATE TABLE payment_methods (
    id             bigint      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    holder_id      bigint      NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    kind           text        NOT NULL CHECK (kind IN ('mtn', 'airtel', 'card')),
    -- A mobile money number in +256 form; empty for a card.
    phone          text        NOT NULL DEFAULT '' CHECK (phone = '' OR phone ~ '^\+256[0-9]{9}$'),
    card_brand     text        NOT NULL DEFAULT '' CHECK (length(card_brand) <= 20),
    card_last4     text        NOT NULL DEFAULT '' CHECK (card_last4 = '' OR card_last4 ~ '^[0-9]{4}$'),
    card_expiry    text        NOT NULL DEFAULT '' CHECK (card_expiry = '' OR card_expiry ~ '^[0-9]{2}/[0-9]{4}$'),
    provider_token text,
    is_primary     boolean     NOT NULL DEFAULT false,
    created_at     timestamptz NOT NULL DEFAULT now(),
    CHECK ((kind = 'card') = (phone = '')),
    CHECK (kind <> 'card' OR card_last4 <> '')
);
CREATE UNIQUE INDEX payment_methods_phone ON payment_methods (holder_id, phone) WHERE phone <> '';
CREATE UNIQUE INDEX payment_methods_primary ON payment_methods (holder_id) WHERE is_primary;

-- +goose Down
DROP TABLE payment_methods;
