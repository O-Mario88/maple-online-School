package schoolperm

import (
	"context"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// Entry is one line in a school's activity log.
type Entry struct {
	School int64
	// User is who did it (0 for Maple itself); Actor is their name as the log shows it.
	User   int64
	Actor  string
	Kind   string
	Action string
	Detail string
	IP     string
	// At is when it happened; zero means now. The seed sets it to bring a sample's history in.
	At time.Time
}

// Record adds an entry to the school's activity log, chained to the entry before it. Entries are written one at a
// time per school, so the chain has a single order.
func Record(ctx context.Context, pool *pgxpool.Pool, e Entry) error {
	return pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error { return RecordIn(ctx, tx, e) })
}

// RecordIn adds an entry inside a transaction the caller already holds, so it stands or falls with the change.
func RecordIn(ctx context.Context, tx pgx.Tx, e Entry) error {
	if _, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtextextended('maple-school-activity', $1))`, e.School); err != nil {
		return fmt.Errorf("lock activity: %w", err)
	}
	actor := e.Actor
	if actor == "" && e.User != 0 {
		if err := tx.QueryRow(ctx, `SELECT COALESCE(NULLIF(full_name, ''), email) FROM accounts_user WHERE id = $1`, e.User).Scan(&actor); err != nil {
			return fmt.Errorf("activity actor: %w", err)
		}
	}
	if actor == "" {
		actor = "System"
	}
	_, err := tx.Exec(ctx, `
		WITH last AS (
			SELECT COALESCE(max(seq), 0) AS seq,
			       COALESCE((SELECT entry_hash FROM school_activity WHERE school_id = $1 ORDER BY seq DESC LIMIT 1), repeat('0', 64)) AS hash
			FROM school_activity WHERE school_id = $1
		), next AS (SELECT seq + 1 AS seq, hash, COALESCE($8::timestamptz, clock_timestamp()) AS at FROM last)
		INSERT INTO school_activity (school_id, seq, at, user_id, actor, kind, action, detail, ip, prev_hash, entry_hash)
		SELECT $1, n.seq, n.at, NULLIF($2, 0), $3, $4, $5, $6, $7, n.hash,
		       school_activity_hash(n.hash, n.seq, n.at, $3, $4, $5, $6, $7)
		FROM next n`,
		e.School, e.User, clip(actor, 120), e.Kind, clip(e.Action, 120), clip(e.Detail, 200), clip(e.IP, 45), when(e.At))
	if err != nil {
		return fmt.Errorf("record activity: %w", err)
	}
	return nil
}

// VerifyChain recomputes the school's chain and answers the first entry (by seq) that no longer matches, or 0.
func VerifyChain(ctx context.Context, pool *pgxpool.Pool, school int64) (int64, error) {
	var bad int64
	err := pool.QueryRow(ctx, `
		SELECT COALESCE(min(seq), 0) FROM (
			SELECT seq, entry_hash, prev_hash,
			       school_activity_hash(prev_hash, seq, at, actor, kind, action, detail, ip) AS want,
			       lag(entry_hash, 1, repeat('0', 64)) OVER (ORDER BY seq) AS before,
			       lag(seq, 1, 0::bigint) OVER (ORDER BY seq) AS before_seq
			FROM school_activity WHERE school_id = $1
		) c WHERE entry_hash <> want OR prev_hash <> before OR seq <> before_seq + 1`, school).Scan(&bad)
	if err != nil {
		return 0, fmt.Errorf("verify activity chain: %w", err)
	}
	return bad, nil
}

// when is the entry's time, or nil for now.
func when(t time.Time) *time.Time {
	if t.IsZero() {
		return nil
	}
	return &t
}

func clip(s string, n int) string {
	r := []rune(s)
	if len(r) > n {
		return string(r[:n])
	}
	return s
}
