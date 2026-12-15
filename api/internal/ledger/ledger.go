// Package ledger is Maple's own general ledger (Edwin's ledger spec of 10 Dec 2026, docs/maple-ledger-spec.md):
// an append-only, double-entry journal in whole shillings where every entry balances, carries its revenue stream
// and posts once per idempotency key. Schools' books are a different ledger (internal/schoolbooks, fin_*).
package ledger

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
)

// Stream is the business line an entry belongs to. Only B2C marketplace entries reach the teacher pools.
type Stream string

const (
	B2CMarketplace   Stream = "B2C_MARKETPLACE"
	B2BInstitutional Stream = "B2B_INSTITUTIONAL"
	AddonTutoring    Stream = "ADDON_TUTORING"
	// WalletTreasury is Study Credits money: top-ups, the segregated bank and its daily sweep (no revenue).
	WalletTreasury Stream = "WALLET_TREASURY"
	// Settlement moves money between balance-sheet accounts with no revenue in it, such as a payout batch.
	Settlement Stream = "SETTLEMENT"
)

// The chart of accounts (migration 00141).
const (
	OperatingBank       = "1000"
	SegregatedWallet    = "1005"
	MobileMoneyClearing = "1010"
	CardClearing        = "1020"
	AppleReceivable     = "1030"
	USDBank             = "1040"
	B2BReceivable       = "1050"
	PrepaidGatewayFees  = "1150"
	DeferredWalletFees  = "1155"
	WalletLiability     = "2005"
	DeferredB2C         = "2010"
	DeferredB2B         = "2020"
	AsyncPool           = "2100"
	LivePool            = "2110"
	TeacherPayable      = "2120"
	TutoringEscrow      = "2130"
	SchoolRebate        = "2200"
	// UnidentifiedReceipts holds a bank deposit above what a provider settlement was expected to pay (phase 23g).
	UnidentifiedReceipts = "2190"
	WithholdingTax       = "2300"
	// The audit and withholding tax spec's accounts (migration 00156, phase 27c).
	TaxReserveBank         = "1008"
	VideoLibrary           = "1610"
	VideoAmortisation      = "1615"
	WithholdingNonResident = "2305"
	CorporateTaxPayable    = "2310"
	DeferredTax            = "2320"
	CurrentTaxExpense      = "6100"
	DeferredTaxExpense     = "6110"
	OpeningBalances        = "3000"
	B2CRevenue             = "4010"
	B2BRevenue             = "4020"
	TutoringCommission     = "4030"
	RealizedFX             = "4900"
	GatewayFees            = "5010"
	AppStoreCommissions    = "5020"
	RefundLoss             = "5030"
	AsyncCOGS              = "5100"
	LiveCOGS               = "5110"
	// TeacherHandEarnings is what Maple Command records by hand for a teacher: earnings and adjustments.
	TeacherHandEarnings = "5120"
	// VideoAmortisationExpense is the month's straight-line share of the video library (migration 00163, phase 27h).
	VideoAmortisationExpense = "5130"
	// Maple's running costs, one account per category of Maple Command's bills (migration 00164, phase 27j).
	CloudInfraExpense     = "5400"
	SoftwareAIExpense     = "5410"
	SalariesExpense       = "5420"
	MarketingExpense      = "5430"
	ContractorsExpense    = "5440"
	AdminOperationExpense = "5450"
)

// poolAccounts are fed only by B2C marketplace revenue.
var poolAccounts = map[string]bool{AsyncPool: true, LivePool: true, AsyncCOGS: true, LiveCOGS: true}

// EntityKind names whose balance a sub-ledger line is.
type EntityKind string

const (
	EntityTeacher EntityKind = "teacher"
	EntitySchool  EntityKind = "school"
	// EntityParent is a Study Credits wallet holder: a parent, or a learner who pays for themself.
	EntityParent EntityKind = "parent"
)

type Entity struct {
	Kind EntityKind
	ID   int64
}

// Foreign is the original amount of a line on a foreign-currency account and the rate it was booked at.
type Foreign struct {
	Currency    string
	AmountMinor int64
	// RateMicros is shillings per unit of the currency, times a million.
	RateMicros int64
}

// Line is one side of an entry, in whole shillings: exactly one of Debit and Credit is above zero.
type Line struct {
	Account string
	Debit   int64
	Credit  int64
	Entity  *Entity
	Foreign *Foreign
}

type Entry struct {
	// Key posts the entry once however often its event arrives: momo:{tx}, revrec:{subscription}:{yyyy_mm}, ...
	Key         string
	Stream      Stream
	Date        time.Time
	Description string
	SourceType  string
	SourceID    string
	// Metadata is kept with the entry as JSON, such as the gross and fee behind a net receipt.
	Metadata map[string]any
	PostedBy *int64
	Lines    []Line

	reverses int64
}

type Posted struct {
	ID int64
	// Created is false when the key had already posted; ID is then that entry.
	Created bool
}

// PeriodStatus is the state of a calendar month. A closing or closed month takes no new entries.
type PeriodStatus string

const (
	PeriodOpen    PeriodStatus = "OPEN"
	PeriodClosing PeriodStatus = "CLOSING"
	PeriodClosed  PeriodStatus = "CLOSED"
)

var (
	ErrInvalid         = errors.New("invalid journal entry")
	ErrUnbalanced      = errors.New("journal entry does not balance")
	ErrStreamIsolation = errors.New("only B2C marketplace entries reach the teacher pools")
	ErrEntityRequired  = errors.New("a sub-ledger line names whose balance it is")
	ErrForeignRequired = errors.New("a foreign-currency account line keeps the foreign amount and rate")
	ErrPeriodLocked    = errors.New("the accounting period is locked")
	ErrAlreadyReversed = errors.New("the entry has already been reversed")
	ErrNotFound        = errors.New("journal entry not found")
)

type account struct {
	currency   string
	entityKind *string
	active     bool
}

// Post records an entry inside the caller's transaction, so it commits or fails with the event it records. A key
// that has already posted returns the earlier entry unchanged.
func Post(ctx context.Context, tx pgx.Tx, e Entry) (Posted, error) {
	if err := e.check(); err != nil {
		return Posted{}, err
	}
	chart, err := loadAccounts(ctx, tx, e.Lines)
	if err != nil {
		return Posted{}, err
	}
	if err := e.checkAccounts(chart); err != nil {
		return Posted{}, err
	}
	if existing, ok, err := byKey(ctx, tx, e.Key); err != nil || ok {
		return Posted{ID: existing}, err
	}
	if err := openPeriod(ctx, tx, e.Date); err != nil {
		return Posted{}, err
	}
	return insert(ctx, tx, e)
}

func (e Entry) check() error {
	switch {
	case strings.TrimSpace(e.Key) == "" || len(e.Key) > 200:
		return fmt.Errorf("%w: an idempotency key of 1 to 200 characters", ErrInvalid)
	case e.Date.IsZero():
		return fmt.Errorf("%w: a date", ErrInvalid)
	case len(e.Lines) < 2:
		return fmt.Errorf("%w: at least two lines", ErrInvalid)
	}
	switch e.Stream {
	case B2CMarketplace, B2BInstitutional, AddonTutoring, WalletTreasury, Settlement:
	default:
		return fmt.Errorf("%w: unknown revenue stream %q", ErrInvalid, e.Stream)
	}
	var debits, credits int64
	for i, l := range e.Lines {
		if l.Debit < 0 || l.Credit < 0 || (l.Debit == 0) == (l.Credit == 0) {
			return fmt.Errorf("%w: line %d needs one positive side", ErrInvalid, i+1)
		}
		if l.Entity != nil && (l.Entity.ID <= 0 || (l.Entity.Kind != EntityTeacher && l.Entity.Kind != EntitySchool && l.Entity.Kind != EntityParent)) {
			return fmt.Errorf("%w: line %d names an unknown entity", ErrInvalid, i+1)
		}
		if f := l.Foreign; f != nil && (len(f.Currency) != 3 || f.AmountMinor < 0 || f.RateMicros <= 0) {
			return fmt.Errorf("%w: line %d has an invalid foreign amount", ErrInvalid, i+1)
		}
		debits += l.Debit
		credits += l.Credit
	}
	if debits != credits {
		return fmt.Errorf("%w: debits %d, credits %d", ErrUnbalanced, debits, credits)
	}
	return nil
}

func (e Entry) checkAccounts(chart map[string]account) error {
	for i, l := range e.Lines {
		a, ok := chart[l.Account]
		if !ok || !a.active {
			return fmt.Errorf("%w: line %d: no open account %q", ErrInvalid, i+1, l.Account)
		}
		if poolAccounts[l.Account] && e.Stream != B2CMarketplace {
			return fmt.Errorf("%w: account %s, stream %s", ErrStreamIsolation, l.Account, e.Stream)
		}
		if a.entityKind != nil && (l.Entity == nil || string(l.Entity.Kind) != *a.entityKind) {
			return fmt.Errorf("%w: account %s needs a %s", ErrEntityRequired, l.Account, *a.entityKind)
		}
		if a.entityKind == nil && l.Entity != nil {
			return fmt.Errorf("%w: account %s has no sub-ledger", ErrInvalid, l.Account)
		}
		if a.currency != "UGX" && (l.Foreign == nil || l.Foreign.Currency != a.currency) {
			return fmt.Errorf("%w: account %s is kept in %s", ErrForeignRequired, l.Account, a.currency)
		}
	}
	return nil
}

func loadAccounts(ctx context.Context, tx pgx.Tx, lines []Line) (map[string]account, error) {
	codes := make([]string, 0, len(lines))
	for _, l := range lines {
		codes = append(codes, l.Account)
	}
	rows, err := tx.Query(ctx, `SELECT code, currency, entity_kind, active FROM chart_of_accounts WHERE code = ANY($1)`, codes)
	if err != nil {
		return nil, fmt.Errorf("read the chart of accounts: %w", err)
	}
	defer rows.Close()
	chart := map[string]account{}
	for rows.Next() {
		var code string
		var a account
		if err := rows.Scan(&code, &a.currency, &a.entityKind, &a.active); err != nil {
			return nil, fmt.Errorf("read the chart of accounts: %w", err)
		}
		chart[code] = a
	}
	return chart, rows.Err()
}

func byKey(ctx context.Context, tx pgx.Tx, key string) (int64, bool, error) {
	var id int64
	err := tx.QueryRow(ctx, `SELECT id FROM journal_entries WHERE idempotency_key = $1`, key).Scan(&id)
	if errors.Is(err, pgx.ErrNoRows) {
		return 0, false, nil
	}
	if err != nil {
		return 0, false, fmt.Errorf("look up the idempotency key: %w", err)
	}
	return id, true, nil
}

// openPeriod makes sure the entry's month exists and is open, holding a share lock on it so the month can't start
// closing until this transaction ends.
func openPeriod(ctx context.Context, tx pgx.Tx, date time.Time) error {
	month := monthOf(date)
	if _, err := tx.Exec(ctx, `INSERT INTO accounting_periods (period_start) VALUES ($1) ON CONFLICT DO NOTHING`, month); err != nil {
		return fmt.Errorf("open the accounting period: %w", err)
	}
	var status PeriodStatus
	if err := tx.QueryRow(ctx, `SELECT status FROM accounting_periods WHERE period_start = $1 FOR SHARE`, month).Scan(&status); err != nil {
		return fmt.Errorf("read the accounting period: %w", err)
	}
	if status != PeriodOpen && !yearEndAdjustment(ctx, tx, date) {
		return fmt.Errorf("%w: %s is %s", ErrPeriodLocked, month.Format("January 2006"), strings.ToLower(string(status)))
	}
	return nil
}

// yearEndAdjustment is whether this transaction is posting a year-end adjustment (PostYearEndAdjustment) dated a
// fiscal year's last day, which may go into the closed June.
func yearEndAdjustment(ctx context.Context, tx pgx.Tx, date time.Time) bool {
	if date.Month() != time.June || date.Day() != 30 {
		return false
	}
	var on bool
	err := tx.QueryRow(ctx, `SELECT COALESCE(current_setting('maple.year_end_adjustment', true), '') = 'on'`).Scan(&on)
	return err == nil && on
}

func insert(ctx context.Context, tx pgx.Tx, e Entry) (Posted, error) {
	metadata := e.Metadata
	if metadata == nil {
		metadata = map[string]any{}
	}
	var reverses *int64
	if e.reverses != 0 {
		reverses = &e.reverses
	}
	var id int64
	err := tx.QueryRow(ctx, `INSERT INTO journal_entries
		(idempotency_key, revenue_stream, entry_date, description, source_type, source_id, metadata, reverses_id, posted_by)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
		ON CONFLICT (idempotency_key) DO NOTHING RETURNING id`,
		e.Key, string(e.Stream), e.Date, e.Description, e.SourceType, e.SourceID, metadata, reverses, e.PostedBy).Scan(&id)
	if errors.Is(err, pgx.ErrNoRows) {
		// Another transaction posted the same key first.
		existing, _, err := byKey(ctx, tx, e.Key)
		return Posted{ID: existing}, err
	}
	if err != nil {
		return Posted{}, fmt.Errorf("post the journal entry: %w", err)
	}
	for i, l := range e.Lines {
		if err := insertLine(ctx, tx, id, i+1, l); err != nil {
			return Posted{}, err
		}
	}
	return Posted{ID: id, Created: true}, nil
}

func insertLine(ctx context.Context, tx pgx.Tx, entry int64, no int, l Line) error {
	var kind *string
	var entityID *int64
	if l.Entity != nil {
		k := string(l.Entity.Kind)
		kind, entityID = &k, &l.Entity.ID
	}
	var cur *string
	var amount, rate *int64
	if l.Foreign != nil {
		cur, amount, rate = &l.Foreign.Currency, &l.Foreign.AmountMinor, &l.Foreign.RateMicros
	}
	_, err := tx.Exec(ctx, `INSERT INTO journal_lines
		(entry_id, line_no, account_code, debit_minor, credit_minor, entity_type, entity_id, foreign_currency, foreign_amount_minor, fx_rate_micros)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
		entry, no, l.Account, l.Debit, l.Credit, kind, entityID, cur, amount, rate)
	if err != nil {
		return fmt.Errorf("post line %d: %w", no, err)
	}
	return nil
}

// Reverse posts the mirror image of an entry, dated date, under its own key. An entry is reversed at most once;
// asking again with the same key returns the reversal already posted.
func Reverse(ctx context.Context, tx pgx.Tx, id int64, key string, date time.Time, reason string) (Posted, error) {
	if existing, ok, err := byKey(ctx, tx, key); err != nil || ok {
		return Posted{ID: existing}, err
	}
	var original Entry
	err := tx.QueryRow(ctx, `SELECT revenue_stream, source_type, source_id FROM journal_entries WHERE id = $1 FOR UPDATE`, id).
		Scan(&original.Stream, &original.SourceType, &original.SourceID)
	if errors.Is(err, pgx.ErrNoRows) {
		return Posted{}, ErrNotFound
	}
	if err != nil {
		return Posted{}, fmt.Errorf("read the entry to reverse: %w", err)
	}
	var reversal int64
	err = tx.QueryRow(ctx, `SELECT id FROM journal_entries WHERE reverses_id = $1`, id).Scan(&reversal)
	if err == nil {
		return Posted{ID: reversal}, ErrAlreadyReversed
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		return Posted{}, fmt.Errorf("look for an earlier reversal: %w", err)
	}
	lines, err := linesOf(ctx, tx, id)
	if err != nil {
		return Posted{}, err
	}
	mirrored := make([]Line, len(lines))
	for i, l := range lines {
		l.Debit, l.Credit = l.Credit, l.Debit
		mirrored[i] = l
	}
	return Post(ctx, tx, Entry{
		Key: key, Stream: original.Stream, Date: date, Description: reason, SourceType: original.SourceType,
		SourceID: original.SourceID, Metadata: map[string]any{"reverses": id}, Lines: mirrored, reverses: id,
	})
}

func linesOf(ctx context.Context, tx pgx.Tx, id int64) ([]Line, error) {
	rows, err := tx.Query(ctx, `SELECT account_code, debit_minor, credit_minor, entity_type, entity_id,
		foreign_currency, foreign_amount_minor, fx_rate_micros FROM journal_lines WHERE entry_id = $1 ORDER BY line_no`, id)
	if err != nil {
		return nil, fmt.Errorf("read the entry's lines: %w", err)
	}
	defer rows.Close()
	var lines []Line
	for rows.Next() {
		var l Line
		var kind, cur *string
		var entityID, amount, rate *int64
		if err := rows.Scan(&l.Account, &l.Debit, &l.Credit, &kind, &entityID, &cur, &amount, &rate); err != nil {
			return nil, fmt.Errorf("read the entry's lines: %w", err)
		}
		if kind != nil && entityID != nil {
			l.Entity = &Entity{Kind: EntityKind(*kind), ID: *entityID}
		}
		if cur != nil && amount != nil && rate != nil {
			l.Foreign = &Foreign{Currency: *cur, AmountMinor: *amount, RateMicros: *rate}
		}
		lines = append(lines, l)
	}
	return lines, rows.Err()
}

// SetPeriod sets the state of the month that holds date.
func SetPeriod(ctx context.Context, tx pgx.Tx, date time.Time, status PeriodStatus) error {
	switch status {
	case PeriodOpen, PeriodClosing, PeriodClosed:
	default:
		return fmt.Errorf("%w: unknown period status %q", ErrInvalid, status)
	}
	_, err := tx.Exec(ctx, `INSERT INTO accounting_periods (period_start, status) VALUES ($1, $2)
		ON CONFLICT (period_start) DO UPDATE SET status = EXCLUDED.status, changed_at = now()`, monthOf(date), string(status))
	if err != nil {
		return fmt.Errorf("set the accounting period: %w", err)
	}
	return nil
}

func monthOf(date time.Time) time.Time {
	return time.Date(date.Year(), date.Month(), 1, 0, 0, 0, 0, time.UTC)
}
