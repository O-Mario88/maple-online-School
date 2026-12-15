-- +goose Up
-- Work-for-hire lesson buyouts (Edwin's audit and WHT spec, 12 Dec 2026, section 4.2 D; phase 27h). Maple buys a
-- teacher's lessons outright: one of its admins records the buyout and it waits ("Awaiting 2nd") until another admin
-- approves the bank transfer (maker-checker, 27f). Approval capitalises the cost in 1610, withholds by the teacher's
-- verified tax profile (2300 or 2305, a WHT ledger row for the month's URA return) and pays the rest from the bank.
-- Each month from the buyout's month the library is amortised straight-line over 36 months: Dr 5130, Cr 1615.
INSERT INTO chart_of_accounts (code, name, account_type, currency, purpose, entity_kind) VALUES
    ('5130', 'Video Library Amortisation', 'expense', 'UGX', 'The month''s straight-line share of the video library (1610) over 36 months', NULL)
ON CONFLICT (code) DO NOTHING;

CREATE TABLE video_buyouts (
    id                   bigint      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    teacher_id           bigint      NOT NULL REFERENCES accounts_user(id),
    title                text        NOT NULL CHECK (length(title) BETWEEN 1 AND 160),
    lessons              integer     NOT NULL CHECK (lessons BETWEEN 1 AND 1000),
    price_per_lesson_ugx bigint      NOT NULL CHECK (price_per_lesson_ugx > 0),
    gross_ugx            bigint      GENERATED ALWAYS AS (lessons * price_per_lesson_ugx) STORED,
    contract_ref         text        NOT NULL CHECK (length(contract_ref) BETWEEN 1 AND 80),
    recorded_by          bigint      NOT NULL REFERENCES accounts_user(id),
    recorded_at          timestamptz NOT NULL DEFAULT now(),
    status               text        NOT NULL DEFAULT 'Awaiting 2nd' CHECK (status IN ('Awaiting 2nd', 'Paid', 'Rejected')),
    decided_by           bigint      REFERENCES accounts_user(id),
    decided_at           timestamptz,
    bank_ref             text        NOT NULL DEFAULT '',
    paid_on              date,
    entry_key            text        UNIQUE REFERENCES journal_entries(idempotency_key),
    wht_ugx              bigint      NOT NULL DEFAULT 0 CHECK (wht_ugx >= 0),
    amortised_months     integer     NOT NULL DEFAULT 0 CHECK (amortised_months BETWEEN 0 AND 36),
    CHECK ((status = 'Awaiting 2nd') = (decided_by IS NULL)),
    CHECK ((decided_by IS NULL) = (decided_at IS NULL)),
    CHECK ((status = 'Paid') = (entry_key IS NOT NULL AND paid_on IS NOT NULL AND bank_ref <> '')),
    CHECK (status = 'Paid' OR amortised_months = 0),
    CONSTRAINT video_buyouts_two_people CHECK (decided_by IS NULL OR decided_by <> recorded_by),
    CONSTRAINT video_buyouts_not_the_payee CHECK (recorded_by <> teacher_id AND (decided_by IS NULL OR decided_by <> teacher_id))
);
CREATE INDEX video_buyouts_to_amortise ON video_buyouts (paid_on) WHERE status = 'Paid' AND amortised_months < 36;

-- +goose Down
DROP TABLE video_buyouts;
DELETE FROM chart_of_accounts WHERE code = '5130' AND NOT EXISTS (SELECT 1 FROM journal_lines WHERE account_code = '5130');
