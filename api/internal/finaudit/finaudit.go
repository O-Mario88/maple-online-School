// Package finaudit keeps a school's finance audit trail (spec part O §64): who created, changed, approved, sent
// back, posted, reversed, reconciled, closed or exported what in the school's books, when, and what it was before and
// after. The trail is append-only; the database refuses to change or delete it (migration 00135).
package finaudit

import (
	"context"
	"encoding/json"
	"fmt"

	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// Event is one thing done to a school's books.
type Event struct {
	School int64
	Actor  pgtype.Int8
	// Action is what happened, such as entry_posted or permissions_changed.
	Action string
	// Object names the kind of record and ObjectID which one, such as entry 42.
	Object    string
	ObjectID  int64
	Reference string
	// Before and After are the record as it was and as it became; either may be nil.
	Before, After any
}

func snapshot(v any) ([]byte, error) {
	if v == nil {
		return nil, nil
	}
	b, err := json.Marshal(v)
	if err != nil {
		return nil, fmt.Errorf("audit snapshot: %w", err)
	}
	return b, nil
}

// Record adds the event to the school's trail.
func Record(ctx context.Context, q *dbgen.Queries, e Event) error {
	before, err := snapshot(e.Before)
	if err != nil {
		return err
	}
	after, err := snapshot(e.After)
	if err != nil {
		return err
	}
	object := pgtype.Int8{Int64: e.ObjectID, Valid: e.ObjectID > 0}
	if err := q.AddFinAudit(ctx, dbgen.AddFinAuditParams{
		SchoolID: e.School, Actor: e.Actor, Action: e.Action, Object: e.Object, ObjectID: object,
		Reference: e.Reference, Before: before, After: after,
	}); err != nil {
		return fmt.Errorf("audit %s: %w", e.Action, err)
	}
	return nil
}
