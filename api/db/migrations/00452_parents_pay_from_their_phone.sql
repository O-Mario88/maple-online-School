-- +goose Up
-- A school's learners each have their own Maple plan, paid from their parent's phone (Edwin, 31 December 2026): the
-- school asks, the parent's network shows the request on the phone, and the parent enters their own PIN.

-- The number the school has for each learner's parent, as +256772410226.
CREATE TABLE school_parent_phones (
    school_id  bigint      NOT NULL REFERENCES institutions_institution(id) ON DELETE CASCADE,
    learner_id bigint      NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    phone      text        NOT NULL CHECK (phone ~ '^\+[1-9][0-9]{7,14}$'),
    set_by     bigint      REFERENCES accounts_user(id) ON DELETE SET NULL,
    set_at     timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (school_id, learner_id)
);
CREATE INDEX school_parent_phones_learner ON school_parent_phones (learner_id);
CREATE INDEX school_parent_phones_set_by ON school_parent_phones (set_by) WHERE set_by IS NOT NULL;

-- The numbers the schools' imported rosters already hold: a row's own fix first, then the column mapped to it.
INSERT INTO school_parent_phones (school_id, learner_id, phone)
SELECT DISTINCT ON (school_id, person_id) school_id, person_id,
       CASE country WHEN 'KE' THEN '+254' ELSE '+256' END || right(digits, 9)
  FROM (SELECT i.school_id, r.person_id, i.created_at, s.country_code AS country,
               regexp_replace(COALESCE(NULLIF(r.fixes->>'Parent Phone', ''), r.raw->>(m.at::int - 1), ''), '\D', '', 'g') AS digits
          FROM roster_import_rows r
          JOIN roster_imports i ON i.id = r.import_id AND i.audience = 'students'
          JOIN institutions_institution s ON s.id = i.school_id
          LEFT JOIN LATERAL (SELECT at FROM jsonb_array_elements_text(i.mapping) WITH ORDINALITY AS c(field, at) WHERE field = 'Parent Phone' LIMIT 1) m ON true
         WHERE r.state = 'imported' AND r.person_id IS NOT NULL) x
 WHERE (country = 'UG' AND digits ~ '^(256|0)?7[0-9]{8}$') OR (country = 'KE' AND digits ~ '^(254|0)?[17][0-9]{8}$')
 ORDER BY school_id, person_id, created_at DESC;

-- A request the school sent names the school and who sent it, and what the parent is asked for in their own money.
ALTER TABLE access_pass_orders
    ADD COLUMN school_id    bigint REFERENCES institutions_institution(id) ON DELETE SET NULL,
    ADD COLUMN asked_by     bigint REFERENCES accounts_user(id) ON DELETE SET NULL,
    ADD COLUMN currency     text   NOT NULL DEFAULT 'UGX' CHECK (currency IN ('UGX', 'KES')),
    ADD COLUMN amount_minor bigint CHECK (amount_minor > 0),
    ADD CONSTRAINT access_pass_orders_amount CHECK (currency = 'UGX' OR amount_minor IS NOT NULL),
    DROP CONSTRAINT access_pass_orders_method_check,
    ADD CONSTRAINT access_pass_orders_method_check CHECK (method IN ('mtn_momo', 'airtel_money', 'mpesa', 'card'));
CREATE INDEX access_pass_orders_school ON access_pass_orders (school_id, learner_id, id DESC) WHERE school_id IS NOT NULL;
CREATE INDEX access_pass_orders_asked_by ON access_pass_orders (asked_by) WHERE asked_by IS NOT NULL;

ALTER TABLE access_subscriptions
    DROP CONSTRAINT access_subscriptions_pay_method_check,
    ADD CONSTRAINT access_subscriptions_pay_method_check CHECK (pay_method IN ('mtn_momo', 'airtel_money', 'mpesa', 'card', 'bank_transfer'));

-- A payment taken in another currency keeps what was taken, so a refund gives that money back.
ALTER TABLE maple_payments
    ADD COLUMN charged_currency text NOT NULL DEFAULT 'UGX' CHECK (charged_currency IN ('UGX', 'KES')),
    ADD COLUMN charged_minor    bigint CHECK (charged_minor > 0),
    ADD CONSTRAINT maple_payments_charged CHECK (charged_currency = 'UGX' OR charged_minor IS NOT NULL),
    DROP CONSTRAINT maple_payments_method_check,
    ADD CONSTRAINT maple_payments_method_check CHECK (method IN ('', 'mtn_momo', 'airtel_money', 'mpesa', 'card'));

-- +goose Down
ALTER TABLE maple_payments
    DROP CONSTRAINT maple_payments_charged,
    DROP COLUMN charged_minor,
    DROP COLUMN charged_currency;
UPDATE maple_payments SET method = '' WHERE method = 'mpesa';
ALTER TABLE maple_payments
    DROP CONSTRAINT maple_payments_method_check,
    ADD CONSTRAINT maple_payments_method_check CHECK (method IN ('', 'mtn_momo', 'airtel_money', 'card'));
UPDATE access_subscriptions SET pay_method = 'mtn_momo' WHERE pay_method = 'mpesa';
ALTER TABLE access_subscriptions
    DROP CONSTRAINT access_subscriptions_pay_method_check,
    ADD CONSTRAINT access_subscriptions_pay_method_check CHECK (pay_method IN ('mtn_momo', 'airtel_money', 'card', 'bank_transfer'));
ALTER TABLE access_pass_orders
    DROP CONSTRAINT access_pass_orders_amount,
    DROP COLUMN amount_minor,
    DROP COLUMN currency,
    DROP COLUMN asked_by,
    DROP COLUMN school_id;
DELETE FROM access_pass_orders WHERE method = 'mpesa';
ALTER TABLE access_pass_orders
    DROP CONSTRAINT access_pass_orders_method_check,
    ADD CONSTRAINT access_pass_orders_method_check CHECK (method IN ('mtn_momo', 'airtel_money', 'card'));
DROP TABLE school_parent_phones;
