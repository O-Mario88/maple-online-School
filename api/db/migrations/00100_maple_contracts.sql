-- +goose Up
-- Maple's own contracts with schools (Maple Command › Finance › Contracts): the negotiated value, discount, commission,
-- term and billing mode of each agreement, in UGX. The status (Active, Renewal Due, Expiring, Expired) isn't stored:
-- the API works it out from the stage and the days left.
CREATE TABLE maple_contracts (
    id                    bigserial PRIMARY KEY,
    number                text NOT NULL UNIQUE CHECK (number ~ '^CON-[0-9]{4}-[0-9]{4}$'),
    institution           text NOT NULL CHECK (char_length(institution) BETWEEN 1 AND 120),
    reference             text NOT NULL DEFAULT '' CHECK (char_length(reference) <= 40),
    type                  text NOT NULL CHECK (type IN ('Enterprise', 'School Plan', 'Content License', 'Service')),
    -- The whole term's value.
    value_ugx             bigint NOT NULL CHECK (value_ugx BETWEEN 1 AND 100000000000),
    -- Percent off the list price: above 15 needs a named approver, above 25 is refused.
    discount_pct          smallint NOT NULL DEFAULT 0 CHECK (discount_pct BETWEEN 0 AND 25),
    discount_approved_by  text NOT NULL DEFAULT '' CHECK (char_length(discount_approved_by) <= 120),
    -- Percent of the value owed to the account manager.
    commission_pct        smallint NOT NULL CHECK (commission_pct BETWEEN 0 AND 10),
    starts_on             date NOT NULL,
    ends_on               date NOT NULL CHECK (ends_on > starts_on),
    billing               text NOT NULL CHECK (billing IN ('Annual', 'Termly', 'Milestone')),
    stage                 text NOT NULL DEFAULT 'Draft' CHECK (stage IN ('Draft', 'Negotiation', 'Signed', 'Terminated')),
    milestone             text NOT NULL DEFAULT '' CHECK (char_length(milestone) <= 60),
    milestone_on          date,
    end_reason            text NOT NULL DEFAULT '' CHECK (char_length(end_reason) <= 300),
    created_at            timestamptz NOT NULL DEFAULT now(),
    CHECK (discount_pct <= 15 OR discount_approved_by <> ''),
    CHECK (stage <> 'Terminated' OR end_reason <> '')
);
CREATE INDEX maple_contracts_starts ON maple_contracts (starts_on DESC, number DESC);

-- Each change to a contract, by whom: drafted, sent for negotiation, signed, renewed, discount changed, ended.
CREATE TABLE maple_contract_events (
    id           bigserial PRIMARY KEY,
    contract_id  bigint NOT NULL REFERENCES maple_contracts (id) ON DELETE CASCADE,
    by_user_id   bigint REFERENCES accounts_user (id) ON DELETE SET NULL,
    by_name      text NOT NULL CHECK (char_length(by_name) BETWEEN 1 AND 120),
    kind         text NOT NULL CHECK (kind IN ('created', 'stage', 'renewed', 'discount', 'ended')),
    action       text NOT NULL CHECK (char_length(action) BETWEEN 1 AND 300),
    at           timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX maple_contract_events_contract ON maple_contract_events (contract_id, at DESC);

-- +goose Down
DROP TABLE maple_contract_events;
DROP TABLE maple_contracts;
