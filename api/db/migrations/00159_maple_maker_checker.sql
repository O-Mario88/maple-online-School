-- +goose Up
-- Maker-checker in the database for Maple's own books (Edwin's audit and WHT spec, 12 Dec 2026, section 3; phase
-- 27f): whatever the app does, nobody both makes and approves. A teacher's tax profile is already verified by someone
-- else (teacher_tax_profiles, 00157). Schools keep their own threshold and authorization policy (00134, 00138).

-- A teacher payout batch's second approver is a real admin, never the admin who paid it.
ALTER TABLE teacher_payout_batches
    ADD COLUMN second_approver_id bigint REFERENCES accounts_user(id) ON DELETE SET NULL,
    ADD CONSTRAINT teacher_payout_batches_two_people CHECK (second_approver_id IS NULL OR second_approver_id <> approved_by);

-- +goose StatementBegin
-- An admin never approves the expense they recorded.
CREATE FUNCTION maple_expense_checker() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.action = 'approved' AND EXISTS (
        SELECT 1 FROM maple_expense_steps s
        WHERE s.expense_id = NEW.expense_id AND s.action = 'recorded' AND s.by_user_id = NEW.by_user_id) THEN
        RAISE EXCEPTION 'an expense is approved by someone other than the admin who recorded it' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END;
$$;
-- +goose StatementEnd
CREATE TRIGGER maple_expense_steps_checker BEFORE INSERT OR UPDATE ON maple_expense_steps
    FOR EACH ROW EXECUTE FUNCTION maple_expense_checker();

-- +goose StatementBegin
-- A teacher never approves their own payout request.
CREATE FUNCTION command_payout_checker() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF EXISTS (SELECT 1 FROM command_payout_requests r WHERE r.id = NEW.request_id AND r.teacher_id = NEW.by_user_id) THEN
        RAISE EXCEPTION 'a payout is approved by someone other than the teacher it pays' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END;
$$;
-- +goose StatementEnd
CREATE TRIGGER command_payout_approvals_checker BEFORE INSERT OR UPDATE ON command_payout_approvals
    FOR EACH ROW EXECUTE FUNCTION command_payout_checker();

-- +goose Down
DROP TRIGGER command_payout_approvals_checker ON command_payout_approvals;
DROP FUNCTION command_payout_checker();
DROP TRIGGER maple_expense_steps_checker ON maple_expense_steps;
DROP FUNCTION maple_expense_checker();
ALTER TABLE teacher_payout_batches DROP CONSTRAINT teacher_payout_batches_two_people, DROP COLUMN second_approver_id;
