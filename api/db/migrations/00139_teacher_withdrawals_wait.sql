-- +goose Up
-- A teacher's withdrawal is a request for Maple to pay them (platform audit P4). It waits in Maple Command's payout
-- approvals as a command_payout_requests row and reads as paid only when that payout is disbursed:
--   requested  - waiting for Maple's admins (Pending, Awaiting 2nd, Approved, Held)
--   processing - in a disbursement run (Scheduled)
--   completed  - the transfer went through (Disbursed)
--   rejected   - Maple refused it; the money can be withdrawn again
-- Rows written before this change, and payouts an admin records as already made, stay completed.

ALTER TABLE teacher_payout_requests DROP CONSTRAINT IF EXISTS teacher_payout_requests_status_check;
UPDATE teacher_payout_requests SET status = 'completed' WHERE status NOT IN ('requested', 'processing', 'completed', 'rejected');
ALTER TABLE teacher_payout_requests
    ADD CONSTRAINT teacher_payout_requests_status_check
    CHECK (status IN ('requested', 'processing', 'completed', 'rejected'));

ALTER TABLE teacher_payout_requests
    ADD COLUMN command_request_id bigint UNIQUE REFERENCES command_payout_requests(id);

-- References for payout requests teachers make (PO-0001 onwards), after any already used.
CREATE SEQUENCE command_payout_request_ref_seq;
SELECT setval('command_payout_request_ref_seq',
              GREATEST(1, COALESCE((SELECT max(substring(reference FROM 4)::bigint) FROM command_payout_requests), 0)),
              EXISTS (SELECT 1 FROM command_payout_requests));

-- +goose StatementBegin
CREATE FUNCTION teacher_payout_follows_command() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    next_status text := CASE NEW.status
        WHEN 'Scheduled' THEN 'processing'
        WHEN 'Disbursed' THEN 'completed'
        WHEN 'Rejected' THEN 'rejected'
        ELSE 'requested'
    END;
    paid record;
BEGIN
    UPDATE teacher_payout_requests SET status = next_status
    WHERE command_request_id = NEW.id AND status <> next_status
    RETURNING teacher_id, amount_minor, currency, reference INTO paid;
    -- The money left Maple: the teacher's wallet records the payout once, when it is paid.
    IF FOUND AND next_status = 'completed' THEN
        INSERT INTO wallet_entries (user_id, amount_minor, currency, kind, reference)
        VALUES (paid.teacher_id, -paid.amount_minor, paid.currency, 'payout', paid.reference);
    END IF;
    RETURN NEW;
END;
$$;
-- +goose StatementEnd

CREATE TRIGGER teacher_payout_follows_command
    AFTER UPDATE OF status ON command_payout_requests
    FOR EACH ROW WHEN (OLD.status IS DISTINCT FROM NEW.status)
    EXECUTE FUNCTION teacher_payout_follows_command();

-- +goose Down
DROP TRIGGER IF EXISTS teacher_payout_follows_command ON command_payout_requests;
DROP FUNCTION IF EXISTS teacher_payout_follows_command();
DROP SEQUENCE IF EXISTS command_payout_request_ref_seq;
ALTER TABLE teacher_payout_requests DROP COLUMN IF EXISTS command_request_id;
ALTER TABLE teacher_payout_requests DROP CONSTRAINT IF EXISTS teacher_payout_requests_status_check;
UPDATE teacher_payout_requests SET status = 'processing' WHERE status IN ('requested', 'rejected');
ALTER TABLE teacher_payout_requests
    ADD CONSTRAINT teacher_payout_requests_status_check CHECK (status IN ('completed', 'processing'));
