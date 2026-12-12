package books

import (
	"context"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/ledger"
)

// A teacher's payout in Maple's ledger (phase 23f, withholding by profile from 27e): what the teacher is owed leaves
// 2120 when the money goes out, the teacher is sent it less the withholding their verified tax profile sets (6% of
// every resident payout since Edwin's decision of 12 Dec 2026; 15% or the treaty rate for a non-resident, in 2305),
// and each payout's withholding is a row of the WHT ledger for the month's URA return.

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
	profile ledger.TaxProfile
	wht     ledger.WHT
}

// newTeacherPayout works out a payout under the rates in force when it is sent and the teacher's tax profile. The
// caller has passed ledger.AuthorizeDisbursement, so the profile is there and verified.
func newTeacherPayout(ctx context.Context, tx pgx.Tx, key string, teacher, gross int64, rail string, at time.Time) (teacherPayout, error) {
	p, err := ledger.PolicyAt(ctx, tx, at)
	if err != nil {
		return teacherPayout{}, fmt.Errorf("payout rates: %w", err)
	}
	profile, err := ledger.TaxProfileOf(ctx, tx, teacher)
	if err != nil {
		return teacherPayout{}, err
	}
	wht := p.WHTFor(profile, gross)
	return teacherPayout{key: key, teacher: teacher, gross: gross, net: gross - wht.Amount, from: payoutAccount(rail), at: at,
		policy: p, profile: profile, wht: wht}, nil
}

// post records the payout and its WHT ledger row once its money has gone. Posting it again changes nothing.
func (t teacherPayout) post(ctx context.Context, tx pgx.Tx) error {
	if _, err := ledger.Post(ctx, tx, t.policy.TeacherPayout(t.key, t.at, t.teacher, t.gross, t.from, t.wht)); err != nil {
		return fmt.Errorf("ledger %s: %w", t.key, err)
	}
	day := t.at.In(eat)
	_, err := tx.Exec(ctx, `INSERT INTO wht_ledgers (entry_key, teacher_id, paid_on, tax_month, classification, tin, gross_ugx, vat_ugx,
			base_ugx, rate_bp, wht_ugx, net_ugx, account_code)
		VALUES ($1, $2, $3, date_trunc('month', $3::date)::date, $4, $5, $6, $7, $8, $9, $10, $11, $12)
		ON CONFLICT (entry_key) DO NOTHING`,
		t.key, t.teacher, time.Date(day.Year(), day.Month(), day.Day(), 0, 0, 0, 0, time.UTC), t.profile.Class, t.profile.TIN,
		t.gross, t.wht.VAT, t.wht.Base, t.wht.RateBP, t.wht.Amount, t.net, t.wht.Account)
	if err != nil {
		return fmt.Errorf("WHT ledger %s: %w", t.key, err)
	}
	return nil
}
