-- +goose Up
-- Hash-chained ledger (Edwin's audit spec, 12 Dec 2026, section 1.2; phase 27a). Every posted journal entry gets one
-- link: entry_hash = sha256(prev_hash | entry_id | posted_at | total debit | canonical lines JSON), where prev_hash is
-- the link before it. Posted entries already refuse any change (00141); a change made around that lock, or a deleted
-- entry, no longer matches its link or the one after it, which the daily audit reports as a P1 blocker.
--
-- The links live beside journal_entries rather than in it because posted rows never change, and an entry's hash
-- needs its lines, which are written after it. A deferred trigger makes the link at commit, one transaction at a
-- time, so the chain has a single order.

-- +goose StatementBegin
CREATE FUNCTION ledger_entry_hash(prev text, entry bigint) RETURNS text LANGUAGE sql STABLE AS $$
    SELECT encode(sha256(convert_to(
        prev || '|' || e.id || '|' || to_char(e.posted_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')
            || '|' || COALESCE((SELECT sum(l.debit_minor) FROM journal_lines l WHERE l.entry_id = e.id), 0)
            || '|' || COALESCE((SELECT jsonb_agg(jsonb_build_object(
                    'no', l.line_no, 'account', l.account_code, 'debit', l.debit_minor, 'credit', l.credit_minor,
                    'entity_type', l.entity_type, 'entity_id', l.entity_id, 'currency', l.foreign_currency,
                    'foreign_amount', l.foreign_amount_minor, 'fx_rate_micros', l.fx_rate_micros) ORDER BY l.line_no)
                FROM journal_lines l WHERE l.entry_id = e.id), '[]'::jsonb)::text,
        'UTF8')), 'hex')
    FROM journal_entries e WHERE e.id = entry
$$;
-- +goose StatementEnd

CREATE TABLE journal_chain (
    seq        bigint      PRIMARY KEY,
    entry_id   bigint      NOT NULL UNIQUE REFERENCES journal_entries(id) ON DELETE CASCADE,
    prev_hash  text        NOT NULL CHECK (prev_hash ~ '^[0-9a-f]{64}$'),
    entry_hash text        NOT NULL CHECK (entry_hash ~ '^[0-9a-f]{64}$'),
    chained_at timestamptz NOT NULL DEFAULT now()
);

-- Links never change: only the explicit test purge may delete one (fin_immutable, 00003).
CREATE TRIGGER journal_chain_immutable BEFORE UPDATE OR DELETE ON journal_chain
    FOR EACH ROW EXECUTE FUNCTION fin_immutable();

-- +goose StatementBegin
CREATE FUNCTION ledger_chain_link(entry bigint) RETURNS void LANGUAGE plpgsql AS $$
DECLARE
    last_seq  bigint;
    last_hash text;
BEGIN
    PERFORM pg_advisory_xact_lock(hashtextextended('maple-ledger-chain', 0));
    SELECT seq, entry_hash INTO last_seq, last_hash FROM journal_chain ORDER BY seq DESC LIMIT 1;
    last_seq := COALESCE(last_seq, 0);
    last_hash := COALESCE(last_hash, repeat('0', 64));
    INSERT INTO journal_chain (seq, entry_id, prev_hash, entry_hash)
    VALUES (last_seq + 1, entry, last_hash, ledger_entry_hash(last_hash, entry));
END;
$$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE FUNCTION ledger_chain_entry() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    -- An entry deleted in the same transaction (a test purge) has nothing to chain.
    IF EXISTS (SELECT 1 FROM journal_entries WHERE id = NEW.id) THEN
        PERFORM ledger_chain_link(NEW.id);
    END IF;
    RETURN NULL;
END;
$$;
-- +goose StatementEnd

CREATE CONSTRAINT TRIGGER journal_entries_chain AFTER INSERT ON journal_entries
    DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION ledger_chain_entry();

-- The entries posted before the chain join it in the order they were posted.
-- +goose StatementBegin
DO $$
DECLARE
    e bigint;
BEGIN
    FOR e IN SELECT id FROM journal_entries ORDER BY posted_at, id LOOP
        PERFORM ledger_chain_link(e);
    END LOOP;
END;
$$;
-- +goose StatementEnd

-- +goose Down
DROP TRIGGER journal_entries_chain ON journal_entries;
DROP FUNCTION ledger_chain_entry();
DROP FUNCTION ledger_chain_link(bigint);
DROP TABLE journal_chain;
DROP FUNCTION ledger_entry_hash(text, bigint);
