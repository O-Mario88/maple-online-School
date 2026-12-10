package books

import (
	"context"
	"errors"
	"fmt"
	"strconv"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/access"
	"github.com/O-Mario88/maple-online-School/api/internal/ledger"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// creditProducts are the plans Study Credits may pay for (the wallet spec's closed loop): Monthly and the 4-month
// Termly Pass. An Annual plan, or a school's, is collected through its provider as before.
var creditProducts = map[string]ledger.Product{"Monthly": ledger.ProductMonthly, "Termly": ledger.ProductTermly}

// payWithCredits pays a learner's cycle with their own Study Credits when they hold enough (the spec's Renewal
// Credits), renewing the subscription and posting the spend in the same transaction. It answers false, with nothing
// changed, when the subscription isn't a learner's Monthly or Termly plan or the credits fall short.
func payWithCredits(ctx context.Context, tx pgx.Tx, q *dbgen.Queries, x dbgen.LockCommandSubscriptionRow, s Subscription, at time.Time) (bool, int64, error) {
	product, ok := creditProducts[s.Billing]
	if !ok || x.SchoolID.Valid || x.Payer != "learner" {
		return false, 0, nil
	}
	var learner int64
	if err := tx.QueryRow(ctx, `SELECT COALESCE(user_id, 0) FROM access_subscriptions WHERE id = $1`, x.ID).Scan(&learner); err != nil {
		return false, 0, fmt.Errorf("read the subscription's learner: %w", err)
	}
	if learner == 0 {
		return false, 0, nil
	}
	months := access.CycleMonths(s.Billing)
	amount := access.CycleCharge(s.Payer, s.MonthlyUGX, s.Billing)
	_, err := ledger.SpendWallet(ctx, tx, ledger.Spend{
		Key: fmt.Sprintf("subscription-credits:%d:%s", x.ID, s.RenewsOn), Holder: learner, Date: at, Product: product,
		Amount: amount, Months: months, SourceType: "access_subscription", SourceID: strconv.FormatInt(x.ID, 10),
	})
	if errors.Is(err, ledger.ErrWalletShort) {
		return false, 0, nil
	}
	if err != nil {
		return false, 0, fmt.Errorf("pay with Study Credits: %w", err)
	}
	renews, _ := time.Parse(time.DateOnly, s.RenewsOn)
	if err := q.RenewSubscription(ctx, dbgen.RenewSubscriptionParams{ID: x.ID, PaidUntil: pgDate(renews.AddDate(0, months, 0))}); err != nil {
		return false, 0, err
	}
	note := fmt.Sprintf("Paid with Study Credits: %s (%s)", s.Name, money(amount, ugx))
	return true, amount, subscriptionEvent(ctx, q, x.ID, "recovered", 0, note)
}
