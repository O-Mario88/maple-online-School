package ledger

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

// Study Credits (docs/maple-wallet-ledger-spec.md, flows 1–3): a closed-loop wallet that only pays for Maple's own
// services. Each holder's wallet_accounts row mirrors their 2005 balance and the gateway fees embedded in it (1155);
// a spend releases those fees in proportion. The database caps a balance at UGX 500,000 and top-ups at UGX
// 1,000,000 in any 30 days. Credits never move between people, are never paid out as cash and earn nothing.

// Product is what Study Credits are spent on.
type Product string

const (
	ProductMonthly  Product = "B2C_MONTHLY"
	ProductTermly   Product = "B2C_TERMLY"
	ProductBootcamp Product = "MAPLE_BOOTCAMP"
	// ProductTutoring is a teacher's own service: it is paid directly to the payment provider, never from the wallet.
	ProductTutoring Product = "TUTORING_1ON1"
)

// allowedWalletProducts are Maple's own services, the only things Study Credits may pay for.
var allowedWalletProducts = map[Product]bool{ProductMonthly: true, ProductTermly: true, ProductBootcamp: true}

var (
	ErrClosedLoopWalletViolation = errors.New("study credits pay only for Maple's own services")
	ErrWalletShort               = errors.New("the wallet holds less than the price")
	ErrWalletCap                 = errors.New("a wallet holds at most UGX 500,000")
	ErrTopUpVelocity             = errors.New("a wallet takes at most UGX 1,000,000 of top-ups in 30 days")
)

// topUpClearing is where each top-up method's money waits for the provider to settle it into 1005. Only payment
// provider rails fund a wallet.
var topUpClearing = map[string]string{"mtn_momo": MobileMoneyClearing, "airtel_money": MobileMoneyClearing, "card": CardClearing}

// Wallet is a holder's balance and the gateway fees embedded in it, in shillings.
type Wallet struct {
	Balance     int64
	DeferredFee int64
}

// TopUp is a confirmed provider payment into a holder's wallet, keyed by the provider's reference.
type TopUp struct {
	Key    string
	Holder int64
	Date   time.Time
	Gross  int64
	Method string
}

// Spend is Study Credits paying for one of Maple's services. Months is the Termly Pass's length; 1 otherwise.
type Spend struct {
	Key        string
	Holder     int64
	Date       time.Time
	Product    Product
	Amount     int64
	Months     int
	SourceType string
	SourceID   string
}

// WalletTopUp is Flow 1: the cash net of the fee waits in clearing, the fee is held in 1155 until the credits are
// spent, and the holder is owed the whole amount.
func (p Policy) WalletTopUp(key string, date time.Time, holder int64, r Receipt) Entry {
	return Entry{Key: key, Stream: WalletTreasury, Date: date, Description: "Study Credits top-up", SourceType: "wallet_topup",
		Metadata: map[string]any{"gross": r.Gross, "fee": r.Fee},
		Lines: lines(
			Line{Account: r.Clearing, Debit: r.net()}, Line{Account: DeferredWalletFees, Debit: r.Fee},
			Line{Account: WalletLiability, Credit: r.Gross, Entity: &Entity{Kind: EntityParent, ID: holder}},
		)}
}

// WalletSale is Flow 2: credits spent on a monthly plan or a bootcamp are earned at once, their share of the
// embedded fees is expensed, and the teacher pools accrue on the net.
func (p Policy) WalletSale(key string, date time.Time, holder, amount, released int64, what string) []Entry {
	vat := p.OutputVAT(amount)
	sale := Entry{Key: key, Stream: B2CMarketplace, Date: date, Description: what + " paid with Study Credits",
		Lines: lines(
			Line{Account: WalletLiability, Debit: amount, Entity: &Entity{Kind: EntityParent, ID: holder}},
			Line{Account: B2CRevenue, Credit: amount - vat}, Line{Account: VATOutput, Credit: vat},
			Line{Account: GatewayFees, Debit: released}, Line{Account: DeferredWalletFees, Credit: released},
		)}
	return []Entry{sale, p.poolAccrual(key, date, amount-vat-released)}
}

// WalletTermlyPass is Flow 3 stage 1: the credits become deferred revenue and their fees a prepayment, earned by
// the monthly recognition run.
func (p Policy) WalletTermlyPass(key string, date time.Time, holder, amount, released int64) Entry {
	vat := p.OutputVAT(amount)
	return Entry{Key: key, Stream: B2CMarketplace, Date: date, Description: "Termly Pass paid with Study Credits",
		Lines: lines(
			Line{Account: WalletLiability, Debit: amount, Entity: &Entity{Kind: EntityParent, ID: holder}},
			Line{Account: DeferredB2C, Credit: amount - vat}, Line{Account: VATOutput, Credit: vat},
			Line{Account: PrepaidGatewayFees, Debit: released}, Line{Account: DeferredWalletFees, Credit: released},
		)}
}

// releasedFee is round(amount × deferred fee / balance), half up: the embedded fees that leave with the credits.
func releasedFee(amount int64, w Wallet) int64 {
	if w.Balance == 0 {
		return 0
	}
	return (2*amount*w.DeferredFee + w.Balance) / (2 * w.Balance)
}

// walletError turns a refusal by the database's wallet checks into the error that names it.
func walletError(err error) error {
	var pg *pgconn.PgError
	if errors.As(err, &pg) {
		switch pg.ConstraintName {
		case "chk_wallet_balance_bounds":
			return ErrWalletCap
		case "chk_wallet_topup_velocity":
			return ErrTopUpVelocity
		}
	}
	return err
}

func lockWallet(ctx context.Context, tx pgx.Tx, holder int64) (Wallet, error) {
	var w Wallet
	err := tx.QueryRow(ctx, `SELECT balance_ugx, deferred_fee_ugx FROM wallet_accounts WHERE holder_id = $1 FOR UPDATE`, holder).
		Scan(&w.Balance, &w.DeferredFee)
	if errors.Is(err, pgx.ErrNoRows) {
		return Wallet{}, nil
	}
	if err != nil {
		return Wallet{}, fmt.Errorf("lock the wallet: %w", err)
	}
	return w, nil
}

// creditWallet adds a top-up to the holder's wallet, opening it on the first.
func creditWallet(ctx context.Context, tx pgx.Tx, holder, balance, fee int64) (Wallet, error) {
	var w Wallet
	err := tx.QueryRow(ctx, `INSERT INTO wallet_accounts (holder_id, balance_ugx, deferred_fee_ugx) VALUES ($1, $2, $3)
		ON CONFLICT (holder_id) DO UPDATE SET balance_ugx = wallet_accounts.balance_ugx + $2,
			deferred_fee_ugx = wallet_accounts.deferred_fee_ugx + $3, updated_at = now()
		RETURNING balance_ugx, deferred_fee_ugx`, holder, balance, fee).Scan(&w.Balance, &w.DeferredFee)
	if err != nil {
		return Wallet{}, fmt.Errorf("update the wallet: %w", walletError(err))
	}
	return w, nil
}

// TopUpWallet records a confirmed top-up once: the wallet, its top-up history (which the database caps) and the
// ledger move together in the caller's transaction. A top-up already recorded returns the wallet unchanged.
func TopUpWallet(ctx context.Context, tx pgx.Tx, t TopUp) (Wallet, error) {
	clearing, ok := topUpClearing[t.Method]
	switch {
	case !ok:
		return Wallet{}, fmt.Errorf("%w: Study Credits are bought by mobile money or card, not %q", ErrInvalid, t.Method)
	case t.Holder <= 0 || t.Gross <= 0 || t.Key == "" || t.Date.IsZero():
		return Wallet{}, fmt.Errorf("%w: a top-up names its holder, key, date and a positive amount", ErrInvalid)
	}
	current, err := lockWallet(ctx, tx, t.Holder)
	if err != nil {
		return Wallet{}, err
	}
	if _, done, err := byKey(ctx, tx, t.Key); err != nil || done {
		return current, err
	}
	p, err := PolicyAt(ctx, tx, t.Date)
	if err != nil {
		return Wallet{}, err
	}
	r := Receipt{Gross: t.Gross, Fee: p.GatewayFee(t.Gross, clearing), Clearing: clearing}
	w, err := creditWallet(ctx, tx, t.Holder, r.Gross, r.Fee)
	if err != nil {
		return Wallet{}, err
	}
	_, err = tx.Exec(ctx, `INSERT INTO wallet_topups (holder_id, idempotency_key, method, gross_ugx, fee_ugx, topped_up_at)
		VALUES ($1, $2, $3, $4, $5, $6)`, t.Holder, t.Key, t.Method, r.Gross, r.Fee, t.Date)
	if err != nil {
		return Wallet{}, fmt.Errorf("record the top-up: %w", walletError(err))
	}
	if _, err := Post(ctx, tx, p.WalletTopUp(t.Key, t.Date, t.Holder, r).WithProvider(ProviderFor(t.Method))); err != nil {
		return Wallet{}, err
	}
	return w, nil
}

// SpendWallet pays for one of Maple's own services with Study Credits. Anything else is refused before the wallet
// or the ledger is touched. The wallet debit, the fee release and the ledger entries are one transaction, the
// caller's, which also grants what was bought; a spend already recorded returns the wallet unchanged.
func SpendWallet(ctx context.Context, tx pgx.Tx, s Spend) (Wallet, error) {
	if !allowedWalletProducts[s.Product] {
		return Wallet{}, fmt.Errorf("%w: %s", ErrClosedLoopWalletViolation, s.Product)
	}
	switch {
	case s.Holder <= 0 || s.Amount <= 0 || s.Key == "" || s.Date.IsZero():
		return Wallet{}, fmt.Errorf("%w: a spend names its holder, key, date and a positive amount", ErrInvalid)
	case s.Product == ProductTermly && (s.Months < 1 || s.Months > maxDeferralMonths):
		return Wallet{}, fmt.Errorf("%w: a Termly Pass lasts 1 to %d months", ErrInvalid, maxDeferralMonths)
	}
	w, err := lockWallet(ctx, tx, s.Holder)
	if err != nil {
		return Wallet{}, err
	}
	if _, done, err := byKey(ctx, tx, s.Key); err != nil || done {
		return w, err
	}
	if s.Amount > w.Balance {
		return Wallet{}, ErrWalletShort
	}
	p, err := PolicyAt(ctx, tx, s.Date)
	if err != nil {
		return Wallet{}, err
	}
	released := releasedFee(s.Amount, w)
	if err := postSpend(ctx, tx, p, s, released); err != nil {
		return Wallet{}, err
	}
	var after Wallet
	err = tx.QueryRow(ctx, `UPDATE wallet_accounts SET balance_ugx = balance_ugx - $2, deferred_fee_ugx = deferred_fee_ugx - $3, updated_at = now()
		WHERE holder_id = $1 RETURNING balance_ugx, deferred_fee_ugx`, s.Holder, s.Amount, released).Scan(&after.Balance, &after.DeferredFee)
	if err != nil {
		return Wallet{}, fmt.Errorf("debit the wallet: %w", walletError(err))
	}
	return after, nil
}

func postSpend(ctx context.Context, tx pgx.Tx, p Policy, s Spend, released int64) error {
	switch s.Product {
	case ProductTermly:
		pass := withSource([]Entry{p.WalletTermlyPass(s.Key, s.Date, s.Holder, s.Amount, released)}, s.SourceType, s.SourceID, "")
		if err := postAll(ctx, tx, pass); err != nil {
			return err
		}
		r := Receipt{Gross: s.Amount, Fee: released, Clearing: WalletLiability, VAT: p.OutputVAT(s.Amount)}
		if err := scheduleDeferral(ctx, tx, s.Key, B2CMarketplace, r, s.Months, s.Date, s.SourceType, s.SourceID); err != nil {
			return err
		}
		_, err := Recognize(ctx, tx, s.Date, s.Key)
		return err
	case ProductBootcamp:
		return postAll(ctx, tx, withSource(p.WalletSale(s.Key, s.Date, s.Holder, s.Amount, released, "Bootcamp"), s.SourceType, s.SourceID, ""))
	default:
		return postAll(ctx, tx, withSource(p.WalletSale(s.Key, s.Date, s.Holder, s.Amount, released, "Monthly plan"), s.SourceType, s.SourceID, ""))
	}
}

// Refund returns unspent Study Credits to the rail that paid for them (Flow 7).
type Refund struct {
	Key    string
	Holder int64
	Date   time.Time
	Amount int64
}

// WalletRefund is Flow 7, Option A: the holder is paid back in full out of the segregated bank, and Maple absorbs
// the credits' embedded fee as a refund loss. Option B (passing the fee on) waits for legal approval.
func (p Policy) WalletRefund(key string, date time.Time, holder, amount, released int64) Entry {
	return Entry{Key: key, Stream: WalletTreasury, Date: date, Description: "Study Credits refunded", SourceType: "wallet_refund",
		Metadata: map[string]any{"amount": amount, "fee": released},
		Lines: lines(
			Line{Account: WalletLiability, Debit: amount, Entity: &Entity{Kind: EntityParent, ID: holder}},
			Line{Account: SegregatedWallet, Credit: amount},
			Line{Account: RefundLoss, Debit: released}, Line{Account: DeferredWalletFees, Credit: released},
		)}
}

// RefundWallet takes refunded credits out of the wallet once, with their share of the embedded fees, and posts
// Flow 7. Checking the hold and sending the money back through the provider are the caller's.
func RefundWallet(ctx context.Context, tx pgx.Tx, r Refund) (Wallet, error) {
	if r.Holder <= 0 || r.Amount <= 0 || r.Key == "" || r.Date.IsZero() {
		return Wallet{}, fmt.Errorf("%w: a refund names its holder, key, date and a positive amount", ErrInvalid)
	}
	w, err := lockWallet(ctx, tx, r.Holder)
	if err != nil {
		return Wallet{}, err
	}
	if _, done, err := byKey(ctx, tx, r.Key); err != nil || done {
		return w, err
	}
	if r.Amount > w.Balance {
		return Wallet{}, ErrWalletShort
	}
	p, err := PolicyAt(ctx, tx, r.Date)
	if err != nil {
		return Wallet{}, err
	}
	released := releasedFee(r.Amount, w)
	if _, err := Post(ctx, tx, p.WalletRefund(r.Key, r.Date, r.Holder, r.Amount, released)); err != nil {
		return Wallet{}, err
	}
	var after Wallet
	err = tx.QueryRow(ctx, `UPDATE wallet_accounts SET balance_ugx = balance_ugx - $2, deferred_fee_ugx = deferred_fee_ugx - $3, updated_at = now()
		WHERE holder_id = $1 RETURNING balance_ugx, deferred_fee_ugx`, r.Holder, r.Amount, released).Scan(&after.Balance, &after.DeferredFee)
	if err != nil {
		return Wallet{}, fmt.Errorf("debit the wallet: %w", walletError(err))
	}
	return after, nil
}
