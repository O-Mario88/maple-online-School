-- What Maple Command's Contracts page does beyond drafting, signing, renewing, discounting and ending a contract: each
-- contract's account manager and the school's billing contact, and two more kinds of change in its history: a renewal
-- notice emailed to that contact and an account manager assigned. The platform's figures from before the contracts held
-- here are what the page brings forward (maple_brought_forward, page 'contracts').

-- +goose Up
ALTER TABLE maple_contracts
    ADD COLUMN account_manager text NOT NULL DEFAULT '' CHECK (char_length(account_manager) <= 120),
    ADD COLUMN contact_email   text NOT NULL DEFAULT ''
        CHECK (contact_email = '' OR contact_email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$');

ALTER TABLE maple_contract_events DROP CONSTRAINT maple_contract_events_kind_check;
ALTER TABLE maple_contract_events ADD CONSTRAINT maple_contract_events_kind_check
    CHECK (kind IN ('created', 'stage', 'renewed', 'discount', 'ended', 'notice', 'manager'));

-- +goose Down
DELETE FROM maple_contract_events WHERE kind IN ('notice', 'manager');
ALTER TABLE maple_contract_events DROP CONSTRAINT maple_contract_events_kind_check;
ALTER TABLE maple_contract_events ADD CONSTRAINT maple_contract_events_kind_check
    CHECK (kind IN ('created', 'stage', 'renewed', 'discount', 'ended'));
ALTER TABLE maple_contracts DROP COLUMN contact_email, DROP COLUMN account_manager;
