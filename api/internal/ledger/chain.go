package ledger

// The ledger's hash chain (migration 00154; Edwin's audit spec, 12 Dec 2026, section 1.2). The database links every
// posted entry to the one before it at commit; this file reads the chain's head and checks the links, recomputing
// each hash from the entry and lines as they stand now.

import (
	"context"
	"errors"
	"fmt"
	"strings"

	"github.com/jackc/pgx/v5"
)

// genesisHash is the link before the first entry.
var genesisHash = strings.Repeat("0", 64)

// ChainLink is one entry's place in the chain.
type ChainLink struct {
	Seq     int64  `json:"seq"`
	EntryID int64  `json:"entry_id"`
	Hash    string `json:"hash"`
}

// ChainCheck is what a check of the chain found: how many links it checked, the head it reached, and the entry whose
// link is the first that no longer holds (0 when every link holds).
type ChainCheck struct {
	Checked  int       `json:"checked"`
	Head     ChainLink `json:"head"`
	BrokenAt int64     `json:"broken_at"`
}

// ChainHead is the last link, or the genesis link when nothing is posted yet.
func ChainHead(ctx context.Context, tx pgx.Tx) (ChainLink, error) {
	var h ChainLink
	err := tx.QueryRow(ctx, `SELECT seq, entry_id, entry_hash FROM journal_chain ORDER BY seq DESC LIMIT 1`).Scan(&h.Seq, &h.EntryID, &h.Hash)
	if errors.Is(err, pgx.ErrNoRows) {
		return ChainLink{Hash: genesisHash}, nil
	}
	if err != nil {
		return h, fmt.Errorf("read the chain head: %w", err)
	}
	return h, nil
}

// VerifyChain checks every link after the one numbered after (0 for the whole chain). A link fails when it doesn't
// name the hash of the link before it, which is what a deleted entry leaves behind, or when its hash no longer matches
// its entry and lines, which is what a changed amount leaves behind.
func VerifyChain(ctx context.Context, tx pgx.Tx, after int64) (ChainCheck, error) {
	check := ChainCheck{Head: ChainLink{Seq: after, Hash: genesisHash}}
	if after > 0 {
		err := tx.QueryRow(ctx, `SELECT entry_id, entry_hash FROM journal_chain WHERE seq = $1`, after).Scan(&check.Head.EntryID, &check.Head.Hash)
		if err != nil && !errors.Is(err, pgx.ErrNoRows) {
			return check, fmt.Errorf("read the chain's starting link: %w", err)
		}
	}
	rows, err := tx.Query(ctx, `SELECT seq, entry_id, prev_hash, entry_hash, COALESCE(ledger_entry_hash(prev_hash, entry_id), '')
		FROM journal_chain WHERE seq > $1 ORDER BY seq`, after)
	if err != nil {
		return check, fmt.Errorf("read the chain: %w", err)
	}
	defer rows.Close()
	for rows.Next() {
		var link ChainLink
		var prev, now string
		if err := rows.Scan(&link.Seq, &link.EntryID, &prev, &link.Hash, &now); err != nil {
			return check, err
		}
		check.Checked++
		if check.BrokenAt == 0 && (prev != check.Head.Hash || now != link.Hash) {
			check.BrokenAt = link.EntryID
		}
		check.Head = link
	}
	return check, rows.Err()
}
