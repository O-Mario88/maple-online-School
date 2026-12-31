package ledger

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"
)

// methodClearing is the account a payment method's money lands in; a bank or cash payment carries no gateway fee.
var methodClearing = map[string]string{
	"mtn_momo": MobileMoneyClearing, "airtel_money": MobileMoneyClearing, "mpesa": MobileMoneyClearing, "card": CardClearing,
	"bank": OperatingBank, "cash": OperatingBank,
}

// ClearingFor answers the account a payment method's money lands in.
func ClearingFor(method string) (string, bool) {
	c, ok := methodClearing[method]
	return c, ok
}

// PolicyAt answers the rates in force on a date: the latest dated policy row on or before it, or the spec's
// defaults before the first row.
func PolicyAt(ctx context.Context, tx pgx.Tx, date time.Time) (Policy, error) {
	var p Policy
	err := tx.QueryRow(ctx, `SELECT momo_fee_bp, card_fee_bp, app_store_sbp_bp, app_store_standard_bp, async_pool_bp, live_pool_bp, tutor_share_bp,
			wht_bp, wht_threshold_ugx
		FROM ledger_policy WHERE effective_from <= $1 ORDER BY effective_from DESC LIMIT 1`, date).
		Scan(&p.MoMoFeeBP, &p.CardFeeBP, &p.AppStoreSBPBP, &p.AppStoreStandardBP, &p.AsyncPoolBP, &p.LivePoolBP, &p.TutorShareBP,
			&p.WHTBP, &p.WHTThresholdUGX)
	if errors.Is(err, pgx.ErrNoRows) {
		p, err = DefaultPolicy, nil
	}
	if err != nil {
		return Policy{}, fmt.Errorf("read the ledger policy: %w", err)
	}
	p.VAT, err = vatRegisteredOn(ctx, tx, date)
	return p, err
}

// SubscriptionPayment is a confirmed payment for months of access: a learner's (B2C) or a school's (B2B).
type SubscriptionPayment struct {
	// Key is the payment's idempotency key, such as momo:{provider reference}.
	Key        string
	Stream     Stream
	Date       time.Time
	Gross      int64
	Method     string
	Months     int
	SourceType string
	SourceID   string
	// Customer and What name the sale on its receipt entry (the learner or school, and what was bought), for the
	// VAT sales list and its eFRIS receipt.
	Customer string
	What     string
}

const maxDeferralMonths = 36

// RecordSubscription posts a confirmed subscription payment. One B2C month is earned at once (Flow A); anything
// longer, and any school's payment, is deferred (Flow B1, E) and its first month earned now, the rest by the
// monthly recognition run. A payment already recorded changes nothing.
func RecordSubscription(ctx context.Context, tx pgx.Tx, s SubscriptionPayment) error {
	clearing, ok := methodClearing[s.Method]
	switch {
	case !ok:
		return fmt.Errorf("%w: unknown payment method %q", ErrInvalid, s.Method)
	case s.Stream != B2CMarketplace && s.Stream != B2BInstitutional:
		return fmt.Errorf("%w: a subscription is B2C or B2B, not %s", ErrInvalid, s.Stream)
	case s.Gross <= 0 || s.Months < 1 || s.Months > maxDeferralMonths:
		return fmt.Errorf("%w: a subscription pays a positive amount for 1 to %d months", ErrInvalid, maxDeferralMonths)
	}
	p, err := PolicyAt(ctx, tx, s.Date)
	if err != nil {
		return err
	}
	r := Receipt{Gross: s.Gross, Clearing: clearing, VAT: p.OutputVAT(s.Gross)}
	if clearing != OperatingBank {
		r.Fee = p.GatewayFee(s.Gross, clearing)
	}
	provider := ProviderFor(s.Method)
	if s.Stream == B2CMarketplace && s.Months == 1 {
		return postAll(ctx, tx, s.named(withSource(p.Subscription(s.Key, s.Date, r), s.SourceType, s.SourceID, provider)))
	}
	receipt := s.named(withSource([]Entry{p.DeferredReceipt(s.Key, s.Date, s.Stream, r)}, s.SourceType, s.SourceID, provider))
	if err := postAll(ctx, tx, receipt); err != nil {
		return err
	}
	if err := scheduleDeferral(ctx, tx, s.Key, s.Stream, r, s.Months, s.Date, s.SourceType, s.SourceID); err != nil {
		return err
	}
	_, err = Recognize(ctx, tx, s.Date, s.Key)
	return err
}

// Metadata keys naming a sale on its receipt entry.
const (
	MetaCustomer = "customer"
	MetaSaleType = "sale_type"
)

// named puts the payment's customer and what was bought on its first (receipt) entry.
func (s SubscriptionPayment) named(entries []Entry) []Entry {
	if len(entries) == 0 || (s.Customer == "" && s.What == "") {
		return entries
	}
	out := append([]Entry(nil), entries...)
	meta := make(map[string]any, len(out[0].Metadata)+2)
	for k, v := range out[0].Metadata {
		meta[k] = v
	}
	if s.Customer != "" {
		meta[MetaCustomer] = s.Customer
	}
	if s.What != "" {
		meta[MetaSaleType] = s.What
	}
	out[0].Metadata = meta
	return out
}

// scheduleDeferral records a deferred receipt for the monthly recognition run, once per key. r.Clearing is where
// the money came from, so a refund of the unearned part can go back there.
func scheduleDeferral(ctx context.Context, tx pgx.Tx, key string, stream Stream, r Receipt, months int, date time.Time, sourceType, sourceID string) error {
	_, err := tx.Exec(ctx, `INSERT INTO ledger_deferrals (idempotency_key, revenue_stream, clearing, gross, fee, months, first_month, source_type, source_id, vat)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) ON CONFLICT (idempotency_key) DO NOTHING`,
		key, string(stream), r.Clearing, r.Gross, r.Fee, months, monthOf(date), sourceType, sourceID, r.VAT)
	if err != nil {
		return fmt.Errorf("schedule the deferred payment: %w", err)
	}
	return nil
}

// withSource is the entries with their source and the provider holding their money.
func withSource(entries []Entry, sourceType, sourceID, provider string) []Entry {
	out := make([]Entry, len(entries))
	for i, e := range entries {
		e.SourceType, e.SourceID = sourceType, sourceID
		out[i] = e.WithProvider(provider)
	}
	return out
}

func postAll(ctx context.Context, tx pgx.Tx, entries []Entry) error {
	for _, e := range entries {
		if _, err := Post(ctx, tx, e); err != nil {
			return fmt.Errorf("%s: %w", e.Key, err)
		}
	}
	return nil
}

type deferral struct {
	id                   int64
	key                  string
	stream               Stream
	receipt              Receipt
	months, recognized   int
	firstMonth           time.Time
	sourceType, sourceID string
}

// lockDeferrals reads the open deferrals whose key starts with only (” for all) and that have a month due by
// asOf, locking them so two runs can't earn the same month.
func lockDeferrals(ctx context.Context, tx pgx.Tx, asOf time.Time, only string) ([]deferral, error) {
	rows, err := tx.Query(ctx, `SELECT id, idempotency_key, revenue_stream, clearing, gross, fee, months, recognized, first_month, source_type, source_id, vat
		FROM ledger_deferrals
		WHERE refunded_on IS NULL AND recognized < months AND first_month <= $1 AND starts_with(idempotency_key, $2)
		ORDER BY id FOR UPDATE`, monthOf(asOf), only)
	if err != nil {
		return nil, fmt.Errorf("read the deferrals due: %w", err)
	}
	defer rows.Close()
	var due []deferral
	for rows.Next() {
		var d deferral
		if err := rows.Scan(&d.id, &d.key, &d.stream, &d.receipt.Clearing, &d.receipt.Gross, &d.receipt.Fee,
			&d.months, &d.recognized, &d.firstMonth, &d.sourceType, &d.sourceID, &d.receipt.VAT); err != nil {
			return nil, fmt.Errorf("read the deferrals due: %w", err)
		}
		due = append(due, d)
	}
	return due, rows.Err()
}

// monthsDue is how many of a deferral's months have begun by asOf.
func monthsDue(first, asOf time.Time, months int) int {
	n := (asOf.Year()-first.Year())*12 + int(asOf.Month()-first.Month()) + 1
	return max(0, min(n, months))
}

// Recognize is the monthly recognition run: it earns every deferred month that has begun by asOf, limited to
// deferrals whose key starts with only (” for all), and answers how many months it earned. A month whose own
// period is already locked is earned in asOf's month instead. Running it again earns nothing twice.
func Recognize(ctx context.Context, tx pgx.Tx, asOf time.Time, only string) (int, error) {
	due, err := lockDeferrals(ctx, tx, asOf, only)
	if err != nil {
		return 0, err
	}
	earned := 0
	for _, d := range due {
		upTo := monthsDue(d.firstMonth, asOf, d.months)
		for month := d.recognized + 1; month <= upTo; month++ {
			created, err := recognizeMonth(ctx, tx, d, month, asOf)
			if err != nil {
				return earned, err
			}
			if created {
				earned++
			}
		}
		if _, err := tx.Exec(ctx, `UPDATE ledger_deferrals SET recognized = $2 WHERE id = $1`, d.id, upTo); err != nil {
			return earned, fmt.Errorf("mark the months earned: %w", err)
		}
	}
	return earned, nil
}

func recognizeMonth(ctx context.Context, tx pgx.Tx, d deferral, month int, asOf time.Time) (bool, error) {
	date := d.firstMonth.AddDate(0, month-1, 0)
	if locked, err := periodLocked(ctx, tx, date); err != nil {
		return false, err
	} else if locked {
		date = asOf
	}
	p, err := PolicyAt(ctx, tx, date)
	if err != nil {
		return false, err
	}
	entries := withSource(p.DeferredRecognition(d.key, date, d.stream, d.receipt, month, d.months), d.sourceType, d.sourceID, "")
	created := false
	for i, e := range entries {
		posted, err := Post(ctx, tx, e)
		if err != nil {
			return false, fmt.Errorf("%s: %w", e.Key, err)
		}
		if i == 0 {
			created = posted.Created
		}
	}
	return created, nil
}

func periodLocked(ctx context.Context, tx pgx.Tx, date time.Time) (bool, error) {
	var status PeriodStatus
	err := tx.QueryRow(ctx, `SELECT status FROM accounting_periods WHERE period_start = $1`, monthOf(date)).Scan(&status)
	if errors.Is(err, pgx.ErrNoRows) {
		return false, nil
	}
	if err != nil {
		return false, fmt.Errorf("read the accounting period: %w", err)
	}
	return status != PeriodOpen, nil
}

// RefundUnearned refunds what is still unearned of a deferred payment, keyed by the payment's own key: the unearned
// revenue and the VAT it held go back to where the money came from, the fee not yet expensed is written off, and
// nothing already earned, the teacher pools included, is taken back. It answers the amount refunded.
func RefundUnearned(ctx context.Context, tx pgx.Tx, paymentKey, refundKey string, date time.Time) (int64, error) {
	var d deferral
	var refunded *time.Time
	err := tx.QueryRow(ctx, `SELECT id, revenue_stream, clearing, gross, fee, months, recognized, refunded_on, source_type, source_id, vat
		FROM ledger_deferrals WHERE idempotency_key = $1 FOR UPDATE`, paymentKey).
		Scan(&d.id, &d.stream, &d.receipt.Clearing, &d.receipt.Gross, &d.receipt.Fee, &d.months, &d.recognized, &refunded, &d.sourceType, &d.sourceID, &d.receipt.VAT)
	if errors.Is(err, pgx.ErrNoRows) {
		return 0, ErrNotFound
	}
	if err != nil {
		return 0, fmt.Errorf("read the deferred payment: %w", err)
	}
	if refunded != nil {
		return 0, ErrAlreadyReversed
	}
	var earnedGross, earnedFee, earnedVAT int64
	for month := 1; month <= d.recognized; month++ {
		earnedGross += share(d.receipt.earned(), month, d.months)
		earnedFee += share(d.receipt.Fee, month, d.months)
		earnedVAT += share(d.receipt.VAT, month, d.months)
	}
	// The unearned months' VAT goes back with them, out of 2330: the refund is a credit note.
	unearned, feeLeft, vatBack := d.receipt.earned()-earnedGross, d.receipt.Fee-earnedFee, d.receipt.VAT-earnedVAT
	deferred := DeferredB2C
	if d.stream == B2BInstitutional {
		deferred = DeferredB2B
	}
	refund := Entry{Key: refundKey, Stream: d.stream, Date: date, SourceType: d.sourceType, SourceID: d.sourceID,
		Description: "Unearned months refunded", Metadata: map[string]any{"payment": paymentKey},
		Lines: lines(
			Line{Account: deferred, Debit: unearned}, Line{Account: VATOutput, Debit: vatBack},
			Line{Account: d.receipt.Clearing, Credit: unearned + vatBack},
			Line{Account: GatewayFees, Debit: feeLeft}, Line{Account: PrepaidGatewayFees, Credit: feeLeft},
		)}
	if unearned > 0 || feeLeft > 0 || vatBack > 0 {
		var provider string
		if err := tx.QueryRow(ctx, `SELECT COALESCE(metadata->>'provider', '') FROM journal_entries WHERE idempotency_key = $1`, paymentKey).
			Scan(&provider); err != nil && !errors.Is(err, pgx.ErrNoRows) {
			return 0, fmt.Errorf("read the payment's provider: %w", err)
		}
		if _, err := Post(ctx, tx, refund.WithProvider(provider)); err != nil {
			return 0, err
		}
	}
	if _, err := tx.Exec(ctx, `UPDATE ledger_deferrals SET refunded_on = $2 WHERE id = $1`, d.id, date); err != nil {
		return 0, fmt.Errorf("mark the payment refunded: %w", err)
	}
	return unearned + vatBack, nil
}
