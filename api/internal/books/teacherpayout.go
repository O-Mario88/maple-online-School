package books

import (
	"context"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/ledger"
)

// A teacher's payout in Maple's ledger (phase 23f): what the teacher is owed leaves 2120 when the money goes out,
// the teacher is sent it less withholding tax above the threshold (6% over UGX 1,000,000, as Edwin decided), and
// the tax waits in 2300 for URA.

// payoutAccount is the account a payout's money leaves from, by the rail that sends it: mobile money and card
// payouts come out of the provider's balance, a bank transfer out of the operating bank.
func payoutAccount(rail string) string {
	switch rail {
	case "mtn_momo", "airtel_money":
		return ledger.MobileMoneyClearing
	case "card":
		return ledger.CardClearing
	}
	return ledger.OperatingBank
}

// teacherPayout is one payout to a teacher: gross is what leaves their payable, net what they are sent.
type teacherPayout struct {
	key     string
	teacher int64
	gross   int64
	net     int64
	from    string
	at      time.Time
	policy  ledger.Policy
}

// newTeacherPayout works out a payout under the rates in force when it is sent.
func newTeacherPayout(ctx context.Context, tx pgx.Tx, key string, teacher, gross int64, rail string, at time.Time) (teacherPayout, error) {
	p, err := ledger.PolicyAt(ctx, tx, at)
	if err != nil {
		return teacherPayout{}, fmt.Errorf("payout rates: %w", err)
	}
	return teacherPayout{key: key, teacher: teacher, gross: gross, net: gross - p.Withholding(gross), from: payoutAccount(rail), at: at, policy: p}, nil
}

// post records the payout once its money has gone. Posting it again changes nothing.
func (t teacherPayout) post(ctx context.Context, tx pgx.Tx) error {
	if _, err := ledger.Post(ctx, tx, t.policy.TeacherPayout(t.key, t.at, t.teacher, t.gross, t.from)); err != nil {
		return fmt.Errorf("ledger %s: %w", t.key, err)
	}
	return nil
}
