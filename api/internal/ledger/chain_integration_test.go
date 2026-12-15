package ledger

import (
	"context"
	"errors"
	"regexp"
	"testing"

	"github.com/jackc/pgx/v5"
)

var sha256Hex = regexp.MustCompile(`^[0-9a-f]{64}$`)

var errUndo = errors.New("undo the test's change")

func (b book) head() ChainLink {
	b.t.Helper()
	var h ChainLink
	err := pgx.BeginFunc(context.Background(), b.pool, func(tx pgx.Tx) error {
		var err error
		h, err = ChainHead(context.Background(), tx)
		return err
	})
	if err != nil {
		b.t.Fatal(err)
	}
	return h
}

func (b book) verify(after int64) ChainCheck {
	b.t.Helper()
	var c ChainCheck
	err := pgx.BeginFunc(context.Background(), b.pool, func(tx pgx.Tx) error {
		var err error
		c, err = VerifyChain(context.Background(), tx, after)
		return err
	})
	if err != nil {
		b.t.Fatal(err)
	}
	return c
}

// Every posted entry is chained to the one before it by SHA-256, the chain can't be edited, and a change to a posted
// amount or a deleted entry shows up as the first broken link (Edwin's audit spec, 12 Dec 2026, section 1.2).
func TestEveryPostedEntryIsHashChained(t *testing.T) {
	b := newBook(t)
	ctx := context.Background()
	start := b.head()
	var ids []int64
	for _, key := range []string{"momo:chain-1", "momo:chain-2", "momo:chain-3"} {
		p, err := b.post(subscription(key))
		if err != nil {
			t.Fatal(err)
		}
		ids = append(ids, p.ID)
	}

	clean := b.verify(start.Seq)
	if clean.Checked != 3 || clean.BrokenAt != 0 {
		t.Fatalf("three new links, none broken: %+v", clean)
	}
	if !sha256Hex.MatchString(clean.Head.Hash) || clean.Head.EntryID != ids[2] {
		t.Errorf("the head is the last entry's SHA-256: %+v", clean.Head)
	}
	var prev2, hash1 string
	if err := b.pool.QueryRow(ctx, `SELECT (SELECT prev_hash FROM journal_chain WHERE entry_id = $2), (SELECT entry_hash FROM journal_chain WHERE entry_id = $1)`, ids[0], ids[1]).Scan(&prev2, &hash1); err != nil {
		t.Fatal(err)
	}
	if prev2 != hash1 {
		t.Errorf("each link names the hash before it: %s vs %s", prev2, hash1)
	}

	if _, err := b.pool.Exec(ctx, `UPDATE journal_chain SET entry_hash = repeat('0', 64) WHERE entry_id = $1`, ids[1]); err == nil {
		t.Error("the chain itself can't be edited")
	}

	// Someone with the database owner's rights turns the lock off and changes a posted amount: the chain names it.
	err := pgx.BeginFunc(ctx, b.pool, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `ALTER TABLE journal_lines DISABLE TRIGGER journal_lines_immutable`); err != nil {
			return err
		}
		for _, q := range []string{
			`UPDATE journal_lines SET debit_minor = debit_minor + 1 WHERE entry_id = $1 AND line_no = (SELECT min(line_no) FROM journal_lines WHERE entry_id = $1 AND debit_minor > 0)`,
			`UPDATE journal_lines SET credit_minor = credit_minor + 1 WHERE entry_id = $1 AND line_no = (SELECT min(line_no) FROM journal_lines WHERE entry_id = $1 AND credit_minor > 0)`,
		} {
			if _, err := tx.Exec(ctx, q, ids[1]); err != nil {
				return err
			}
		}
		c, err := VerifyChain(ctx, tx, start.Seq)
		if err != nil {
			return err
		}
		if c.BrokenAt != ids[1] {
			t.Errorf("a changed amount breaks its own link: %+v", c)
		}
		return errUndo
	})
	if !errors.Is(err, errUndo) {
		t.Fatal(err)
	}

	// A deleted entry leaves the next link pointing at a hash that is no longer there.
	err = pgx.BeginFunc(ctx, b.pool, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `SELECT set_config('maple.ledger_purge', 'on', true)`); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `DELETE FROM journal_lines WHERE entry_id = $1`, ids[1]); err != nil {
			return err
		}
		_, err := tx.Exec(ctx, `DELETE FROM journal_entries WHERE id = $1`, ids[1])
		return err
	})
	if err != nil {
		t.Fatal(err)
	}
	if c := b.verify(start.Seq); c.BrokenAt != ids[2] {
		t.Errorf("a deleted entry breaks the link after it: %+v", c)
	}
}
