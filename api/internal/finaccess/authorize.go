package finaccess

import (
	"context"
	"errors"
	"fmt"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// Objects that a high-risk action is authorized on (spec §7).
const (
	OnBill    = "bill"
	OnPayment = "payment"
	OnInvoice = "invoice"
	OnPeriod  = "period"
)

// Objects are the kinds of item an authorization may be recorded on.
var Objects = []string{OnBill, OnPayment, OnInvoice, OnPeriod}

// ErrNotAuthorized means the item has no authorization left to use.
var ErrNotAuthorized = errors.New("no independent authorization")

// ErrOwnAuthorization means the only authorization was recorded by the person executing the item.
var ErrOwnAuthorization = errors.New("authorized by the person executing it")

// UseAuthorization spends the oldest unused independent authorization for the item, inside the caller's transaction:
// the action goes ahead once and the authorization can't let anything else through. Someone else must have recorded
// it.
func UseAuthorization(ctx context.Context, q *dbgen.Queries, school int64, object string, id int64, action string, by int64) error {
	a, err := q.OpenAuthorization(ctx, dbgen.OpenAuthorizationParams{SchoolID: school, Object: object, ObjectID: id, Actor: by})
	if errors.Is(err, pgx.ErrNoRows) {
		return ErrNotAuthorized
	}
	if err != nil {
		return fmt.Errorf("authorization: %w", err)
	}
	if a.AuthorizedBy == by {
		return ErrOwnAuthorization
	}
	if err := q.UseAuthorization(ctx, dbgen.UseAuthorizationParams{ID: a.ID, Action: action, UsedBy: pgtype.Int8{Int64: by, Valid: by > 0}}); err != nil {
		return fmt.Errorf("use authorization: %w", err)
	}
	return nil
}
